import 'reflect-metadata';
jest.mock('./admin-live-map.service', () => ({
  AdminLiveMapService: class AdminLiveMapService {},
  LIVE_MAP_MIN_SIGNATURE_AGE_S: 60,
  LIVE_MAP_MAX_SIGNATURE_AGE_S: 172800,
  LIVE_MAP_MAX_SIGNATURE_LIMIT: 250000,
}));
import {
  INestApplication,
  ValidationPipe,
  type ExecutionContext,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuthGuard } from '@nestjs/passport';
import { AdminLiveMapController } from './admin-live-map.controller';
import { AdminLiveMapService } from './admin-live-map.service';

describe('Admin live map endpoints', () => {
  let app: INestApplication;
  const liveMap = { getLiveMap: jest.fn(), getWeather: jest.fn() };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AdminLiveMapController],
      providers: [{ provide: AdminLiveMapService, useValue: liveMap }],
    })
      .overrideGuard(AuthGuard('jwt'))
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const request = context.switchToHttp().getRequest();
          request.user = {
            isAdmin: request.headers['x-test-role'] === 'admin',
            permissions:
              request.headers['x-test-role'] === 'editor' ? ['MAP_EDITOR'] : [],
          };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication({ logger: false });
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    await app.listen(0, '127.0.0.1');
  });
  afterAll(async () => app?.close());
  beforeEach(() => {
    liveMap.getLiveMap.mockReset().mockResolvedValue({ spacecraft: [] });
    liveMap.getWeather.mockReset().mockResolvedValue([]);
  });
  async function request(path: string, role = 'admin') {
    return fetch(`${await app.getUrl()}/starmap/admin/${path}`, {
      headers: { 'x-test-role': role },
    });
  }

  it.each(['player', 'editor'])(
    'returns 403 for %s even with map editor permission',
    async (role) => {
      expect((await request('layers/3/live-map', role)).status).toBe(403);
      expect((await request('weather', role)).status).toBe(403);
      expect(liveMap.getLiveMap).not.toHaveBeenCalled();
      expect(liveMap.getWeather).not.toHaveBeenCalled();
    },
  );

  it('passes parsed options to the service for admins', async () => {
    const response = await request(
      'layers/3/live-map?maxSignatureAge=900&signatureLimit=500&shipId=7',
    );
    expect(response.status).toBe(200);
    expect(liveMap.getLiveMap).toHaveBeenCalledWith(
      3,
      expect.objectContaining({ maxSignatureAge: 900, signatureLimit: 500, shipId: 7 }),
    );
    expect((await request('weather')).status).toBe(200);
  });

  it.each([
    'maxSignatureAge=59',
    'maxSignatureAge=172801',
    'signatureLimit=0',
    'signatureLimit=250001',
    'shipId=0',
    'shipId=1.5',
  ])('rejects invalid options: %s', async (query) => {
    expect((await request(`layers/3/live-map?${query}`)).status).toBe(400);
    expect(liveMap.getLiveMap).not.toHaveBeenCalled();
  });
});
