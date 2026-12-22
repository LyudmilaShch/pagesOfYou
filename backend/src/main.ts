import { NestFactory, Reflector } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { configureJsonParsers } from './common/json-parsers';
import { AppModule } from './app.module';
import { getCorsOrigins } from './common/utils/cors.util';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // ---------------------------------------------------------------------------
  // Behind a reverse proxy (nginx, a cloud load balancer) — TRUST_PROXY is the number of proxy
  // hops in front of the app, so `req.ip` is the visitor's real address, not the proxy's. The
  // guest AI generation limit (AiUsageService) and the throttler both key on it. Unset locally.
  // ---------------------------------------------------------------------------
  if (process.env.TRUST_PROXY) {
    const hops = Number(process.env.TRUST_PROXY);
    app.set('trust proxy', Number.isFinite(hops) ? hops : process.env.TRUST_PROXY);
  }

  // ---------------------------------------------------------------------------
  // CORS — allow requests from the Vue frontend
  // ---------------------------------------------------------------------------
  // Must be registered before useStaticAssets below: Express runs middleware in
  // registration order, and express.static() fully handles (and ends) a matching
  // request itself — registering it first meant /uploads/* responses never picked
  // up the Access-Control-Allow-Origin header, only /api/* ones did. Konva needs
  // that header on frame/photo images (crossOrigin="anonymous", required for pixel
  // filters) or the browser blocks the load, showing as a missing frame/image.
  app.enableCors({
    origin: getCorsOrigins(),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // ---------------------------------------------------------------------------
  // Static files — uploads served at /uploads/* (outside the /api prefix)
  // ---------------------------------------------------------------------------
  app.useStaticAssets(join(process.cwd(), 'uploads'), { prefix: '/uploads' });

  // ---------------------------------------------------------------------------
  // Global prefix
  // ---------------------------------------------------------------------------
  app.setGlobalPrefix('api');
  configureJsonParsers(app);

  // ---------------------------------------------------------------------------
  // Global validation pipe
  // ---------------------------------------------------------------------------
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  // ---------------------------------------------------------------------------
  // Global exception filter — unified error response format
  // ---------------------------------------------------------------------------
  app.useGlobalFilters(new GlobalExceptionFilter());

  // ---------------------------------------------------------------------------
  // Global response interceptor — wraps data in { success: true, data: ... }
  // ---------------------------------------------------------------------------
  app.useGlobalInterceptors(new TransformInterceptor());

  // ---------------------------------------------------------------------------
  // Global JWT guard — all routes require auth unless decorated with @Public()
  // ---------------------------------------------------------------------------
  const reflector = app.get(Reflector);
  app.useGlobalGuards(new JwtAuthGuard(reflector));

  // ---------------------------------------------------------------------------
  // Swagger — available at /api/docs
  // ---------------------------------------------------------------------------
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Вау, ми! API')
    .setDescription('SaaS API for personalized magazines')
    .setVersion('1.0')
    .addBearerAuth()
    .addServer('http://localhost:3000', 'Local')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
      tagsSorter: 'alpha',
    },
  });

  // ---------------------------------------------------------------------------
  // Graceful shutdown — NestJS calls BeforeApplicationShutdown hooks on signals
  // ---------------------------------------------------------------------------
  app.enableShutdownHooks();

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------
  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  // Render's proxy reuses a connection for up to about 75s. Node closes an idle socket after 5s,
  // and the next request on that socket comes back as 502 with nothing in the app log.
  const server = app.getHttpServer() as { keepAliveTimeout: number; headersTimeout: number };
  server.keepAliveTimeout = 120_000;
  server.headersTimeout = 125_000;

  console.log(`\n🚀  Backend running at: http://localhost:${port}/api`);
  console.log(`📖  Swagger docs:       http://localhost:${port}/api/docs\n`);
}

bootstrap().catch((error: unknown) => {
  console.error('Failed to start application:', error);
  process.exit(1);
});
