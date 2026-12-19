import { Res } from '@nestjs/common';
import type { Response } from 'express';
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { OrdersService } from './orders.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { ApplyPromoCodeDto } from './dto/apply-promo-code.dto';
import { SetFulfillmentDto } from './dto/set-fulfillment.dto';
import { SuggestListItemsDto } from './dto/suggest-list-items.dto';
import { CalculateDeliveryDto } from './dto/calculate-delivery.dto';
import { CreateDraftOrderDto } from './dto/create-draft-order.dto';
import { GenerateAiTextsDto } from './dto/generate-ai-texts.dto';
import { RemoveJournalSpreadsDto } from './dto/remove-journal-spreads.dto';
import { ReorderJournalSpreadsDto } from './dto/reorder-journal-spreads.dto';
import { StripJournalPhotoDto } from './dto/strip-journal-photo.dto';
import { SetJournalPageTemplateDto } from './dto/set-journal-page-template.dto';
import { UpsertPlaceholdersDto } from './dto/upsert-placeholders.dto';
import { UpsertQuestionnaireAnswersDto } from './dto/upsert-questionnaire-answers.dto';

@ApiTags('Orders')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new draft order from magazine type pages' })
  create(@CurrentUser() user: JwtPayload, @Body() body: CreateDraftOrderDto) {
    return this.ordersService.createDraft(user.sub, body);
  }

  @Get()
  @ApiOperation({ summary: 'Get current user orders' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  findAll(
    @CurrentUser() user: JwtPayload,
    @Query('page') page = 1,
    @Query('limit') limit = 10,
  ) {
    return this.ordersService.findAllByUser(user.sub, +page, +limit);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get order with journal pages and placeholder values' })
  findOne(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.ordersService.findOne(id, user.sub);
  }

  @Patch(':orderId/journal-pages/:journalPageId/placeholders')
  @ApiOperation({ summary: 'Save placeholder values for a journal page' })
  upsertPlaceholders(
    @CurrentUser() user: JwtPayload,
    @Param('orderId') orderId: string,
    @Param('journalPageId') journalPageId: string,
    @Body() body: UpsertPlaceholdersDto,
  ) {
    return this.ordersService.upsertPlaceholders(orderId, journalPageId, user.sub, body);
  }

  @Post(':orderId/journal-pages/:journalPageId/elements/:elementId/regenerate-ai-text')
  @ApiOperation({
    summary: 'Regenerate one ai-text-placeholder element on demand (not best-effort — surfaces errors)',
  })
  regenerateAiText(
    @CurrentUser() user: JwtPayload,
    @Param('orderId') orderId: string,
    @Param('journalPageId') journalPageId: string,
    @Param('elementId') elementId: string,
  ) {
    return this.ordersService.regenerateAiText(orderId, user.sub, journalPageId, elementId);
  }

  @Post(':orderId/list-items/suggest')
  @ApiOperation({
    summary: 'Suggest items for a LIST question from the other answers (not saved — the customer reviews them)',
  })
  suggestListItems(
    @CurrentUser() user: JwtPayload,
    @Param('orderId') orderId: string,
    @Body() body: SuggestListItemsDto,
  ) {
    return this.ordersService.suggestListItems(orderId, user.sub, body.questionKey, body.count);
  }

  @Post(':orderId/ai-texts/generate')
  @ApiOperation({
    summary:
      'Bring question-driven AI texts up to date with the answers (called when a questionnaire step is left) — best-effort',
  })
  generateAiTextsForAnswers(
    @CurrentUser() user: JwtPayload,
    @Param('orderId') orderId: string,
    @Body() body: GenerateAiTextsDto,
  ) {
    return this.ordersService.generateAiTextsForAnswers(orderId, user.sub, body.questionKeys);
  }

  @Post(':orderId/journal-ai-texts/generate')
  @ApiOperation({
    summary: 'Fill journal-wide AI texts (cover lines etc.) once the questionnaire is finished — best-effort, only empty ones',
  })
  generateJournalAiTexts(@CurrentUser() user: JwtPayload, @Param('orderId') orderId: string) {
    return this.ordersService.generateJournalAiTexts(orderId, user.sub);
  }

  @Patch(':orderId/questionnaire-answers')
  @ApiOperation({
    summary: 'Save questionnaire answers and sync them into bound template elements',
  })
  upsertQuestionnaireAnswers(
    @CurrentUser() user: JwtPayload,
    @Param('orderId') orderId: string,
    @Body() body: UpsertQuestionnaireAnswersDto,
  ) {
    return this.ordersService.upsertQuestionnaireAnswers(orderId, user.sub, body);
  }

  @Post(':orderId/journal-photos/strip')
  @ApiOperation({
    summary:
      'Remove one photo URL from every page snapshot and photo placeholder. Does not accept a canvas document.',
  })
  stripJournalPhoto(
    @CurrentUser() user: JwtPayload,
    @Param('orderId') orderId: string,
    @Body() body: StripJournalPhotoDto,
  ) {
    return this.ordersService.stripJournalPhoto(orderId, user.sub, body);
  }

  @Patch(':orderId/journal-pages/:journalPageId/template')
  @ApiOperation({ summary: 'Apply admin template(s) to a journal slot' })
  setJournalPageTemplate(
    @CurrentUser() user: JwtPayload,
    @Param('orderId') orderId: string,
    @Param('journalPageId') journalPageId: string,
    @Body() body: SetJournalPageTemplateDto,
  ) {
    return this.ordersService.setJournalPageTemplate(orderId, journalPageId, user.sub, body);
  }

  @Post(':orderId/journal-spreads')
  @ApiOperation({ summary: 'Add a spread slot before the back cover' })
  addJournalSpread(@CurrentUser() user: JwtPayload, @Param('orderId') orderId: string) {
    return this.ordersService.addJournalSpread(orderId, user.sub);
  }

  @Delete(':orderId/journal-spreads')
  @ApiOperation({ summary: 'Move spread slots to the recycle bin (restorable via .../restore)' })
  removeJournalSpreads(
    @CurrentUser() user: JwtPayload,
    @Param('orderId') orderId: string,
    @Body() body: RemoveJournalSpreadsDto,
  ) {
    return this.ordersService.removeJournalSpreads(orderId, user.sub, body);
  }

  @Post(':orderId/journal-spreads/:spreadId/restore')
  @ApiOperation({ summary: 'Restore a trashed spread back into the journal' })
  restoreJournalSpread(
    @CurrentUser() user: JwtPayload,
    @Param('orderId') orderId: string,
    @Param('spreadId') spreadId: string,
  ) {
    return this.ordersService.restoreJournalSpread(orderId, user.sub, spreadId);
  }

  @Get(':orderId/journal-spreads/trash')
  @ApiOperation({ summary: 'List soft-deleted spreads still recoverable for this order' })
  listTrashedJournalSpreads(@CurrentUser() user: JwtPayload, @Param('orderId') orderId: string) {
    return this.ordersService.listTrashedJournalSpreads(orderId, user.sub);
  }

  @Patch(':orderId/journal-spreads/reorder')
  @ApiOperation({ summary: 'Reorder spread slots (cover and back cover stay fixed)' })
  reorderJournalSpreads(
    @CurrentUser() user: JwtPayload,
    @Param('orderId') orderId: string,
    @Body() body: ReorderJournalSpreadsDto,
  ) {
    return this.ordersService.reorderJournalSpreads(orderId, user.sub, body);
  }

  @Patch(':id/fulfillment')
  @ApiOperation({ summary: 'Choose PDF layout or print and store the exact journal price' })
  setFulfillment(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() body: SetFulfillmentDto,
  ) {
    return this.ordersService.setFulfillment(id, user.sub, body.fulfillment);
  }

  @Post(':id/delivery/calculate')
  @ApiOperation({
    summary: 'Calculate (stubbed CDEK) and save delivery details for a draft order',
  })
  calculateDelivery(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() body: CalculateDeliveryDto,
  ) {
    return this.ordersService.calculateDelivery(id, user.sub, body);
  }

  @Post(':id/promo-code')
  @ApiOperation({ summary: 'Validate and apply a promo code to a draft order' })
  applyPromoCode(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() body: ApplyPromoCodeDto,
  ) {
    return this.ordersService.applyPromoCode(id, user.sub, body);
  }

  @Delete(':id/promo-code')
  @ApiOperation({ summary: 'Remove the promo code applied to a draft order' })
  removePromoCode(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.ordersService.removePromoCode(id, user.sub);
  }

  @Post(':id/layout/payment')
  payLayout(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Body('confirmed') confirmed: unknown) {
    return this.ordersService.submit(id, user.sub, confirmed === true);
  }

  @Post(':id/layout/pdf')
  async download(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Res() res: Response) {
    const result = await this.ordersService.downloadLayout(id, user.sub);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="journal.pdf"',
      'Cache-Control': 'private, no-store',
    }).send(result);
  }

  @Post(':id/layout/issue')
  reportIssue(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Body('message') message: unknown,
    @Body('network') network: unknown, @Body('profile') profile: unknown) {
    return this.ordersService.reportLayoutIssue(id, user.sub, message, network, profile);
  }

  @Post(':id/submit')
  @ApiOperation({ summary: 'Submit order (DRAFT → SUBMITTED)' })
  submit(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.ordersService.submit(id, user.sub);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancel order' })
  cancel(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.ordersService.cancel(id, user.sub);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a draft order (soft delete) — only DRAFT orders can be deleted' })
  remove(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.ordersService.remove(id, user.sub);
  }
}
