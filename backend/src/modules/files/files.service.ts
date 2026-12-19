import { assertOrderEditable } from '../orders/assert-order-editable';
import {
  BadRequestException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { StorageCleanupService } from '../storage-cleanup/storage-cleanup.service';
import { randomBytes, randomUUID } from 'crypto';
import { extname } from 'path';
import { PrismaService } from '../../database';
import { YandexStorageProvider } from '../../shared/storage/yandex-storage.provider';
import { prepareOrderPhoto } from './prepare-order-photo';
import {
  MAX_IMAGE_UPLOAD_SIZE_BYTES,
  MAX_IMAGE_UPLOAD_SIZE_MB,
} from '../../shared/constants/upload.constants';
import { guestGalleryCutoff } from './guest-gallery-ttl.util';
import { isPhoneUploadSessionActive, phoneUploadExpiresAt } from './phone-upload-session.util';

export interface RequestUploadUrlDto {
  /** Original file name — stored for display purposes */
  originalName: string;
  /** MIME type, e.g. "image/jpeg" */
  mimeType: string;
  /** File size in bytes — validated against upload limit */
  size: number;
}

export interface UploadUrlResponse {
  /** Presigned PUT URL — client uploads directly to Yandex Object Storage */
  uploadUrl: string;
  /** Public CDN URL — save after confirming upload */
  publicUrl: string;
  /** Storage key — pass back to confirmUpload() */
  storageKey: string;
}

/** Who a gallery request is acting as — either a signed-in user (identity.userId) or a guest
 * session (a scope.guestId, no auth). Exactly one of scope.orderId/scope.guestId is expected. */
export interface GalleryIdentity {
  userId?: string;
}

export interface GalleryScope {
  orderId?: string;
  guestId?: string;
}

// Presigned uploads go straight to object storage and skip `prepareOrderPhoto`, so HEIC
// must not be allowed here — nothing would convert it, and Chrome could not display it.
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: YandexStorageProvider,
    private readonly cleanup: StorageCleanupService,
  ) {}

  /**
   * Step 1: Generate presigned upload URL for client-side direct upload to Yandex Object Storage.
   * Does NOT create a DB record yet.
   */
  async requestUploadUrl(userId: string, dto: RequestUploadUrlDto): Promise<UploadUrlResponse> {
    if (dto.size > MAX_IMAGE_UPLOAD_SIZE_BYTES) {
      throw new Error(`File size exceeds the limit of ${MAX_IMAGE_UPLOAD_SIZE_MB} MB`);
    }

    if (!ALLOWED_MIME_TYPES.includes(dto.mimeType)) {
      throw new Error(`Unsupported file type: ${dto.mimeType}`);
    }

    const ext = dto.mimeType.split('/')[1];
    const storageKey = `uploads/${userId}/${randomUUID()}.${ext}`;

    const result = await this.storage.generateUploadUrl({
      key: storageKey,
      contentType: dto.mimeType,
      expiresIn: 900,
    });

    return {
      uploadUrl: result.uploadUrl,
      publicUrl: result.publicUrl,
      storageKey,
    };
  }

  /**
   * Step 2: Confirm that the client successfully uploaded the file.
   * Creates the UploadedFile record in the database.
   *
   * TODO: Optionally trigger a worker to generate a preview/thumbnail.
   */
  async confirmUpload(
    userId: string,
    storageKey: string,
    meta: { originalName: string; mimeType: string; size: number },
  ) {
    const url = this.storage.getFileUrl(storageKey);

    const file = await this.prisma.uploadedFile.create({
      data: {
        userId,
        storageKey,
        url,
        originalName: meta.originalName,
        mimeType: meta.mimeType,
        size: meta.size,
      },
    });

    this.logger.log(`File confirmed: ${file.id} for user ${userId}`);
    return file;
  }

  private async assertOwnsOrder(orderId: string, userId: string, editing = false): Promise<void> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId, deletedAt: null },
      select: { status: true },
    });

    if (!order) {
      throw new NotFoundException('Order not found.');
    }
    if (editing) assertOrderEditable(order.status);
  }

  /** General authenticated uploads (no scope) keep working exactly as before;
   * `scope.orderId`/`scope.guestId` additionally attach the file to an order or guest gallery. */
  async registerLocalUpload(
    file: Express.Multer.File | undefined,
    identity: GalleryIdentity,
    scope: GalleryScope & { width?: number; height?: number },
  ) {
    if (!file) {
      throw new BadRequestException('File is required.');
    }

    let userId: string | null = identity.userId ?? null;
    let orderId: string | null = null;
    let guestId: string | null = null;

    if (scope.orderId) {
      if (!identity.userId) {
        throw new UnauthorizedException('Sign in to upload to an order gallery.');
      }
      await this.assertOwnsOrder(scope.orderId, identity.userId, true);
      orderId = scope.orderId;
    } else if (scope.guestId) {
      // Guest gallery uploads aren't tied to an account, even if the caller happens to also be
      // signed in — the guest token is what the frontend keeps reading the gallery back by.
      guestId = scope.guestId;
      userId = null;
    } else if (!identity.userId) {
      throw new UnauthorizedException('Sign in to upload files.');
    }

    return this.persistUploadedFile(file, {
      userId,
      orderId,
      guestId,
      width: scope.width,
      height: scope.height,
    });
  }

  /** Admin counterpart of `registerLocalUpload` — an admin isn't the order's owner, so it bypasses
   * `assertOwnsOrder` (only requires the order to exist), and attributes the file to the order's
   * own customer so the record looks identical to one the customer uploaded themselves. */
  async registerAdminUpload(
    orderId: string,
    file: Express.Multer.File | undefined,
    dimensions: { width?: number; height?: number },
  ) {
    if (!file) {
      throw new BadRequestException('File is required.');
    }

    const order = await this.prisma.order.findFirst({
      where: { id: orderId, deletedAt: null },
      select: { userId: true },
    });

    if (!order) {
      throw new NotFoundException('Order not found.');
    }

    return this.persistUploadedFile(file, {
      userId: order.userId,
      orderId,
      guestId: null,
      width: dimensions.width,
      height: dimensions.height,
    });
  }

  // Uploads straight to Yandex Object Storage (see orderPhotoUploadInterceptor — the file
  // arrives as an in-memory buffer, not a disk path) instead of writing to local disk: the
  // previous version wrote into `uploads/order-photos` on whatever container happened to be
  // running, which Render (and most PaaS hosts) wipes on every restart/redeploy — every photo a
  // customer or admin uploaded this way silently vanished the next time the service redeployed.
  private async persistUploadedFile(
    file: Express.Multer.File,
    data: {
      userId: string | null;
      orderId: string | null;
      guestId: string | null;
      width?: number;
      height?: number;
    },
  ) {
    const prepared = await prepareOrderPhoto(file);
    if (prepared.convertedFromHeic) {
      this.logger.log(
        `Converted HEIC/HEIF "${file.originalname}" (${file.size} bytes) to JPEG ${prepared.width}x${prepared.height} (${prepared.buffer.length} bytes)`,
      );
    }

    const key = `order-photos/${randomUUID()}${prepared.extension ?? extname(file.originalname)}`;
    const url = await this.storage.uploadBuffer(key, prepared.buffer, prepared.mimetype);

    return this.prisma.uploadedFile.create({
      data: {
        userId: data.userId,
        orderId: data.orderId,
        guestId: data.guestId,
        guestTouchedAt: data.guestId ? new Date() : null,
        storageKey: key,
        url,
        originalName: file.originalname,
        mimeType: prepared.mimetype,
        size: prepared.buffer.length,
        // Converted HEIC carries dimensions from the decoder (browsers other than Safari
        // cannot measure a HEIC file). Everything else keeps the client measurement.
        width: prepared.width ?? data.width ?? null,
        height: prepared.height ?? data.height ?? null,
      },
    });
  }

  /**
   * Removes the photo from every journal page that still shows it, then deletes the object.
   * A storage failure leaves `deletedAt` set so the nightly cleanup can retry the object.
   */
  async deleteFile(fileId: string, identity: GalleryIdentity & GalleryScope): Promise<void> {
    const file = await this.getOwnedFileOrThrow(fileId, identity);
    await this.cleanup.forgetUploadedFile(file);
    this.logger.log(`File deleted: ${fileId}`);
  }

  async setFavorite(fileId: string, identity: GalleryIdentity & GalleryScope, isFavorite: boolean) {
    const file = await this.getOwnedFileOrThrow(fileId, identity);

    return this.prisma.uploadedFile.update({
      where: { id: file.id },
      data: { isFavorite },
    });
  }

  /** Admin counterpart of `list({ orderId })` — no ownership check, just the order's photos. */
  async listForAdmin(orderId: string) {
    return this.prisma.uploadedFile.findMany({
      where: { orderId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  async setFavoriteForAdmin(orderId: string, fileId: string, isFavorite: boolean) {
    const file = await this.getOrderScopedFileOrThrow(fileId, orderId);

    return this.prisma.uploadedFile.update({
      where: { id: file.id },
      data: { isFavorite },
    });
  }

  async deleteForAdmin(orderId: string, fileId: string): Promise<void> {
    const file = await this.getOrderScopedFileOrThrow(fileId, orderId);
    await this.cleanup.forgetUploadedFile(file);
    this.logger.log(`File deleted by admin: ${fileId}`);
  }

  private async getOrderScopedFileOrThrow(fileId: string, orderId: string) {
    const file = await this.prisma.uploadedFile.findFirst({
      where: { id: fileId, orderId, deletedAt: null },
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    return file;
  }

  /** Re-parents a guest's gallery photos onto a real order once one exists (e.g. at
   * registration/checkout) — not called from anywhere yet (that flow doesn't exist yet), but the
   * file model already supports it, so wiring the endpoint now avoids a second migration later. */
  async claimGuestPhotos(
    guestId: string,
    orderId: string,
    userId: string,
  ): Promise<{ count: number }> {
    await this.assertOwnsOrder(orderId, userId, true);

    const result = await this.prisma.uploadedFile.updateMany({
      where: { guestId, orderId: null, deletedAt: null },
      data: { guestId: null, orderId, userId },
    });

    this.logger.log(`Claimed ${result.count} guest photo(s) for order ${orderId}`);
    return { count: result.count };
  }

  /**
   * Opens a one-hour phone upload link bound to the gallery the computer is already using.
   * The upload token goes into the QR. The revoke token stays on the computer.
   */
  async createPhoneUploadSession(identity: GalleryIdentity, scope: GalleryScope) {
    const hasOrder = Boolean(scope.orderId);
    const hasGuest = Boolean(scope.guestId);
    if (hasOrder === hasGuest) {
      throw new BadRequestException('Укажите заказ или гостевую галерею.');
    }

    let orderId: string | null = null;
    let guestId: string | null = null;
    let userId: string | null = null;

    if (scope.orderId) {
      if (!identity.userId) {
        throw new UnauthorizedException('Войдите, чтобы добавить фото в этот заказ.');
      }
      await this.assertOwnsOrder(scope.orderId, identity.userId, true);
      orderId = scope.orderId;
      userId = identity.userId;
    } else if (scope.guestId) {
      guestId = scope.guestId;
    }

    const session = await this.prisma.phoneUploadSession.create({
      data: {
        uploadToken: randomBytes(32).toString('base64url'),
        revokeToken: randomBytes(32).toString('base64url'),
        orderId,
        guestId,
        userId,
        expiresAt: phoneUploadExpiresAt(),
      },
    });

    return {
      uploadToken: session.uploadToken,
      revokeToken: session.revokeToken,
      expiresAt: session.expiresAt,
    };
  }

  /** Public check for the phone page. Does not reveal which gallery the link belongs to. */
  async phoneUploadSessionStatus(uploadToken: string): Promise<{ valid: boolean; expiresAt: Date | null }> {
    const session = await this.prisma.phoneUploadSession.findUnique({
      where: { uploadToken },
      select: { expiresAt: true, revokedAt: true },
    });

    if (!session) {
      return { valid: false, expiresAt: null };
    }

    return {
      valid: isPhoneUploadSessionActive(session),
      expiresAt: session.expiresAt,
    };
  }

  /** Phone upload. The token stands in for the computer's login or guest id. */
  async uploadPhoneSessionImage(
    uploadToken: string,
    file: Express.Multer.File | undefined,
    dimensions: { width?: number; height?: number },
  ) {
    const session = await this.prisma.phoneUploadSession.findUnique({
      where: { uploadToken },
    });

    if (!session || !isPhoneUploadSessionActive(session)) {
      throw new GoneException('Ссылка больше не действует.');
    }

    return this.registerLocalUpload(
      file,
      { userId: session.userId ?? undefined },
      {
        orderId: session.orderId ?? undefined,
        guestId: session.guestId ?? undefined,
        width: dimensions.width,
        height: dimensions.height,
      },
    );
  }

  /** Called when the computer leaves step 2. Unknown tokens stay unknown. */
  async revokePhoneUploadSession(revokeToken: string): Promise<{ revoked: true }> {
    const session = await this.prisma.phoneUploadSession.findUnique({
      where: { revokeToken },
      select: { id: true, revokedAt: true },
    });

    if (!session) {
      throw new NotFoundException('Phone upload session not found.');
    }

    if (!session.revokedAt) {
      await this.prisma.phoneUploadSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
    }

    return { revoked: true };
  }

  /** Refreshes the 14-day window for every photo still owned by this guest gallery. */
  async touchGuestGallery(guestId: string): Promise<{ count: number }> {
    await this.purgeAbandonedGuestPhotos();
    const result = await this.prisma.uploadedFile.updateMany({
      where: { guestId, orderId: null, deletedAt: null },
      data: { guestTouchedAt: new Date() },
    });
    return { count: result.count };
  }

  /**
   * Soft-deletes guest photos whose gallery has not been touched for 14 days (the guest draft
   * lifetime). Claimed photos (`orderId` set) are kept.
   *
   * The nightly cleanup (and the external cron) is what actually deletes the objects. This pass
   * only hides them from the gallery the next time any guest list is opened.
   */
  async purgeAbandonedGuestPhotos(now = new Date()): Promise<{ count: number }> {
    const cutoff = guestGalleryCutoff(now);
    const result = await this.prisma.uploadedFile.updateMany({
      where: {
        guestId: { not: null },
        orderId: null,
        deletedAt: null,
        OR: [
          { guestTouchedAt: { lt: cutoff } },
          { guestTouchedAt: null, createdAt: { lt: cutoff } },
        ],
      },
      data: { deletedAt: now },
    });
    if (result.count > 0) {
      this.logger.log(`Purged ${result.count} abandoned guest photo(s)`);
    }
    return { count: result.count };
  }

  private async getOwnedFileOrThrow(fileId: string, identity: GalleryIdentity & GalleryScope) {
    const file = await this.prisma.uploadedFile.findFirst({
      where: { id: fileId, deletedAt: null },
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    const owns =
      (file.userId != null && identity.userId != null && file.userId === identity.userId) ||
      (file.guestId != null && identity.guestId != null && file.guestId === identity.guestId);

    if (!owns) {
      // 404, not 403 — don't reveal that the id exists to a caller who doesn't own it.
      throw new NotFoundException('File not found');
    }

    if (file.orderId && identity.userId) await this.assertOwnsOrder(file.orderId, identity.userId, true);
    return file;
  }

  /**
   * Return files scoped to an order gallery, a guest gallery, or (legacy, no scope) all files
   * uploaded by the current user.
   */
  async list(identity: GalleryIdentity, scope: GalleryScope) {
    if (scope.orderId) {
      if (!identity.userId) {
        throw new UnauthorizedException('Sign in to view this order gallery.');
      }
      await this.assertOwnsOrder(scope.orderId, identity.userId);
      return this.prisma.uploadedFile.findMany({
        where: { orderId: scope.orderId, deletedAt: null },
        orderBy: { createdAt: 'desc' },
      });
    }

    if (scope.guestId) {
      // Opportunistic purge: there is no scheduler in this service. Galleries nobody opens
      // stay until the next list/touch. A dedicated cron would only matter for guests who
      // never come back — see the TODO on `purgeAbandonedGuestPhotos`.
      await this.purgeAbandonedGuestPhotos();
      return this.prisma.uploadedFile.findMany({
        where: { guestId: scope.guestId, deletedAt: null },
        orderBy: { createdAt: 'desc' },
      });
    }

    if (!identity.userId) {
      throw new UnauthorizedException('Sign in to view your files.');
    }

    return this.findAllByUser(identity.userId);
  }

  /**
   * Return files uploaded by the current user.
   */
  async findAllByUser(userId: string) {
    return this.prisma.uploadedFile.findMany({
      where: { userId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }
}
