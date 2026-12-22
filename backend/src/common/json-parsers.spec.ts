import { Body, Controller, Patch, Post, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AdminLoginDto } from '../modules/admin-auth/dto/admin-login.dto';
import { configureJsonParsers } from './json-parsers';

@Controller('admin')
class ParserTestController {
  @Post('auth/login')
  login(@Body() body: AdminLoginDto) {
    return { email: body.email };
  }

  @Patch('settings')
  settings(@Body() body: { gallery: string }) {
    return { length: body.gallery.length };
  }
}

describe('JSON request parsing', () => {
  let app: NestExpressApplication;
  let base: string;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ controllers: [ParserTestController] }).compile();
    app = module.createNestApplication<NestExpressApplication>();
    app.setGlobalPrefix('api');
    configureJsonParsers(app);
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    await app.listen(0, '127.0.0.1');
    base = (await app.getUrl()) + '/api/admin';
  });

  afterAll(() => app.close());

  const send = (path: string, method: string, body: object) =>
    fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('passes both login fields through validation', async () => {
    const email = 'test@example.com';
    const response = await send('/auth/login', 'POST', { email, password: 'test-only' });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ email });
  });

  it('allows large JSON only on the settings route', async () => {
    const gallery = 'x'.repeat(120_000);
    const response = await send('/settings', 'PATCH', { gallery });
    expect(await response.json()).toEqual({ length: gallery.length });
    expect((await send('/auth/login', 'POST', { gallery })).status).toBe(413);
  });
});
