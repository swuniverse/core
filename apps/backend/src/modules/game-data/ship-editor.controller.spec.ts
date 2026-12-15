import { FabricationEditorController } from './fabrication-editor.controller';
import { FabricationEditorService } from './fabrication-editor.service';
import { AuthGuard } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { ShipEditorController } from './ship-editor.controller';
import { ShipEditorService } from './ship-editor.service';
import { AdminGameDataController } from './admin-game-data.controller';
import { GameDataChangeLogService } from './game-data-change-log.service';

it('denies non-admins all ship editor routes with HTTP 403', async () => {
  const moduleRef = await Test.createTestingModule({
    controllers: [FabricationEditorController, ShipEditorController, AdminGameDataController],
    providers: [
      { provide: FabricationEditorService, useValue: {} },
      { provide: ShipEditorService, useValue: {} },
      { provide: GameDataChangeLogService, useValue: {} },
    ],
  })
    .overrideGuard(AuthGuard('jwt'))
    .useValue({ canActivate: () => true })
    .compile();
  const app = moduleRef.createNestApplication();
  try {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    for (const [method, path] of [
      ['GET', 'ship-building'],
      ['GET', 'fabrication'],
      ['GET', 'references'],
      ['POST', 'fabrication/modules'],
      ['PUT', 'fabrication/items/test'],
      ['DELETE', 'fabrication/stats/1'],
      ['POST', 'rumps'],
      ['PUT', 'classes/X'],
      ['DELETE', 'rumps/1'],
      ['POST', 'layouts'],
      ['PUT', 'hangar/X'],
      ['DELETE', 'layouts/X'],
    ]) {
      const result = await fetch(url + '/admin/game-data/' + path, { method });
      expect(result.status).toBe(403);
    }
  } finally {
    await app.close();
  }
});
