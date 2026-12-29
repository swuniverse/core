import type { StarmapLaneDto, StarmapTextureDto } from '@swuniverse/shared';
import {
  Controller,
  NotFoundException,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Req,
  Query,
  DefaultValuePipe,
  ParseBoolPipe,
  UseGuards,
  ParseIntPipe,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RequiresGameAccess } from '../game-status/game-status.guard';
import { AdminGuard } from '../auth/admin.guard';
import { PermissionGuard, RequirePermission } from '../auth/permission.guard';
import { Permission } from '../auth/permissions';
import { StarmapService } from './starmap.service';
import { StarmapAdminService } from './starmap-admin.service';
import { StarmapQueryService } from './starmap-query.service';
import { ExplorationService } from './exploration.service';
import { InfluenceService } from './influence.service';
import { WormholeService } from './wormhole.service';
import { LayerAccessService, type LayerReader } from './layer-access.service';
import { LayerAccessGuard } from './layer-access.guard';
import type {
  ApplyStarWarsPresetOptionsDto,
  ApplyStarWarsPresetResultDto,
  DefaultStarWarsGalaxySeedResultDto,
  StarmapBorderTypeDto,
  StarmapBulkEditFieldsDto,
  StarmapCreateBorderTypeDto,
  StarmapCreateLayerDto,
  StarmapCreateMapRegionDto,
  StarmapCreateSystemDto,
  StarmapUpdateSystemCatalogDto,
  StarmapCreateWormholeDto,
  StarmapDiscoverFieldDto,
  StarmapExploredSectorDto,
  StarmapExplorationStateDto,
  StarmapFieldTypeDto,
  StarmapFillSectorDto,
  StarmapGalaxyFieldDto,
  StarmapGenerateSystemsDto,
  StarmapGenerateTacticalGalaxyDto,
  StarmapGenerateTacticalGalaxyResultDto,
  StarmapWorldResetTacticalDto,
  StarmapWorldResetTacticalResultDto,
  StarmapInfluenceAreaDto,
  StarmapInitializeGridDto,
  StarmapLayerDto,
  StarmapLayerOverviewDto,
  StarmapMapRegionDto,
  StarmapOperationResultDto,
  StarmapSetEmptyToStuResultDto,
  StarmapResetUninhabitedResultDto,
  StarmapSetEmptyToSwuResultDto,
  StarmapRegenerateSystemDto,
  StarmapSectorDto,
  StarmapSystemDetailDto,
  StarmapSystemFieldDto,
  StarmapCelestialObjectDto,
  StarmapSystemGridDto,
  StarmapSystemListItemDto,
  StarmapSystemTypeOptionDto,
  StarmapUpdateBorderTypeDto,
  StarmapUpdateGalaxyFieldDto,
  StarmapUpdateMapRegionDto,
  StarmapUpdateSystemFieldDto,
  StarmapUpdateCelestialObjectDto,
  StarmapWormholeDto,
} from '@swuniverse/shared';

@Controller('starmap')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'), LayerAccessGuard)
export class StarmapController {
  constructor(
    private readonly starmapService: StarmapService,
    private readonly starmapAdminService: StarmapAdminService,
    private readonly starmapQueryService: StarmapQueryService,
    private readonly explorationService: ExplorationService,
    private readonly influenceService: InfluenceService,
    private readonly wormholeService: WormholeService,
    private readonly layerAccess: LayerAccessService,
  ) {}

  private bypassFog(user: {
    isAdmin?: boolean;
    permissions?: string[];
  }): boolean {
    return !!user.isAdmin || (user.permissions ?? []).includes('MAP_EDITOR');
  }

  @Get('layers')
  async getLayers(@Req() req: { user: LayerReader }): Promise<StarmapLayerDto[]> {
    const layers = await this.layerAccess.getLayers(req.user);
    return layers.map(({ id, name, width, height, sectorSize, isDefault, isFinished, isHidden, awardKey }) => ({
      id, name, width, height, sectorSize, isDefault, isFinished, isHidden, awardKey,
    }));
  }

  @Get('layers/:layerId/systems')
  async getSystemsInLayer(
    @Param('layerId', ParseIntPipe) layerId: number,
    @Req()
    req: { user: { sub: number; isAdmin?: boolean; permissions?: string[] } },
  ): Promise<StarmapSystemListItemDto[]> {
    if (this.bypassFog(req.user)) {
      return this.starmapService.getSystemsInLayer(layerId);
    }
    return this.starmapService.getExploredSystemsInLayer(
      req.user.sub,
      layerId,
      this.explorationService,
    );
  }

  @Get('layers/:layerId/fields')
  async getAllFields(
    @Param('layerId', ParseIntPipe) layerId: number,
    @Req()
    req: { user: { sub: number; isAdmin?: boolean; permissions?: string[] } },
    @Query('includeNebulaTextures', new DefaultValuePipe(true), ParseBoolPipe)
    includeNebulaTextures = true,
  ): Promise<StarmapGalaxyFieldDto[]> {
    if (this.bypassFog(req.user)) {
      return this.starmapQueryService.getAllLayerFields(req.user.sub, layerId, includeNebulaTextures);
    }
    return this.starmapQueryService.getExploredLayerFields(
      req.user.sub,
      layerId,
      this.explorationService,
      includeNebulaTextures,
    );
  }

  @Get('layers/:layerId/textures')
  getTextures(
    @Param('layerId', ParseIntPipe) layerId: number,
    @Req() { user }: { user: LayerReader },
  ): Promise<StarmapTextureDto[]> {
    return this.starmapQueryService.layerTextures(
      user.sub, layerId, this.explorationService, this.bypassFog(user),
    );
  }

  @Get('layers/:layerId/influence')
  async getLayerInfluence(
    @Param('layerId', ParseIntPipe) layerId: number,
    @Req() { user }: { user: LayerReader },
  ): Promise<StarmapInfluenceAreaDto[]> {
    const layer = await this.starmapService.getLayerById(layerId);
    const areas = await this.influenceService.getInfluenceInSector(layerId, 1, layer.width, 1, layer.height);
    if (!areas.length || this.bypassFog(user)) return areas;
    const known = await this.starmapQueryService.overlayFields(user.sub, layerId, this.explorationService, false);
    const cells = new Set(known.map(({ cx, cy }) => `${cx}:${cy}`));
    return areas.filter(({ cx, cy }) => cells.has(`${cx}:${cy}`));
  }

  @Get('layers/:layerId/navigation')
  async getNavigation(
    @Param('layerId', ParseIntPipe) layerId: number,
    @Req() { user }: { user: LayerReader },
  ): Promise<StarmapLaneDto[]> {
    const routes = await this.starmapQueryService.getVisibleHyperspaceRoutes(
      user.sub, layerId, this.explorationService,
    );
    return routes.flatMap(route => route.segments.map(segment => ({
      from: segment.fromSystem.id, to: segment.toSystem.id,
    })));
  }

  @Get('layers/:layerId/sectors')
  getSectorsInLayer(
    @Param('layerId', ParseIntPipe) layerId: number,
    @Req()
    req: { user: { sub: number; isAdmin?: boolean; permissions?: string[] } },
  ): Promise<StarmapSectorDto[]> {
    if (this.bypassFog(req.user))
      return this.starmapService.getSectorsInLayer(layerId);
    return this.starmapQueryService.getExploredGalaxySectors(
      req.user.sub,
      layerId,
      this.explorationService,
    );
  }

  @Get('layers/:layerId/sectors/:sectorX/:sectorY')
  async getSectorFields(
    @Param('layerId', ParseIntPipe) layerId: number,
    @Param('sectorX', ParseIntPipe) sectorX: number,
    @Param('sectorY', ParseIntPipe) sectorY: number,
    @Req()
    req: { user: { sub: number; isAdmin?: boolean; permissions?: string[] } },
  ): Promise<StarmapGalaxyFieldDto[]> {
    if (this.bypassFog(req.user)) {
      return this.starmapQueryService.getGalaxySectorFields(
        layerId,
        sectorX,
        sectorY,
      );
    }
    const explored = await this.starmapQueryService.getExploredSectorFields(
      req.user.sub,
      layerId,
      sectorX,
      sectorY,
      this.explorationService,
    );
    return explored.fields;
  }

  @Get('layers/:id/wormholes')
  listLayerWormholes(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StarmapWormholeDto[]> {
    return this.wormholeService.listForLayer(id);
  }

  @Get('systems/:id/grid')
  async getSystemGrid(
    @Param('id', ParseIntPipe) id: number,
    @Req()
    req: { user: { sub: number; isAdmin?: boolean; permissions?: string[] } },
  ): Promise<StarmapSystemGridDto> {
    await this.assertSystemEntryAccess(id, req.user);
    return this.starmapQueryService.getSystemGrid(id);
  }

  @Get('systems/:id')
  async getSystemDetail(
    @Param('id', ParseIntPipe) id: number,
    @Req()
    req: { user: { sub: number; isAdmin?: boolean; permissions?: string[] } },
  ): Promise<StarmapSystemDetailDto> {
    await this.assertSystemEntryAccess(id, req.user);
    return this.starmapService.getSystemDetail(id);
  }

  private async assertSystemEntryAccess(
    systemId: number,
    user: { sub: number; isAdmin?: boolean; permissions?: string[] },
  ): Promise<void> {
    if (this.bypassFog(user)) return;
    if (await this.explorationService.isSystemExplored(user.sub, systemId)) return;
    throw new NotFoundException('System not found');
  }

  // --- Exploration / Fog of War ---

  @Get('layers/:layerId/explored-sector/:sectorX/:sectorY')
  async getExploredSectorFields(
    @Req()
    req: { user: { sub: number; isAdmin?: boolean; permissions?: string[] } },
    @Param('layerId', ParseIntPipe) layerId: number,
    @Param('sectorX', ParseIntPipe) sectorX: number,
    @Param('sectorY', ParseIntPipe) sectorY: number,
  ): Promise<StarmapExploredSectorDto> {
    if (this.bypassFog(req.user)) {
      const fields = await this.starmapQueryService.getGalaxySectorFields(
        layerId,
        sectorX,
        sectorY,
      );
      return {
        fields: fields.map((f) => ({
          ...f,
          explorationLevel: 'FULL' as const,
        })),
        hiddenCount: 0,
      };
    }
    return this.starmapQueryService.getExploredSectorFields(
      req.user.sub,
      layerId,
      sectorX,
      sectorY,
      this.explorationService,
    );
  }

  @Get('layers/:layerId/exploration')
  getExplorationState(
    @Req() req: { user: { sub: number } },
    @Param('layerId', ParseIntPipe) layerId: number,
  ): Promise<StarmapExplorationStateDto[]> {
    return this.explorationService
      .getExploredFields(req.user.sub, layerId)
      .then((states) =>
        states.map((s) => ({
          cx: s.cx,
          cy: s.cy,
          explorationLevel: s.explorationLevel,
        })),
      );
  }

  @Post('exploration/discover-field')
  async discoverField(
    @Req() req: { user: { sub: number } },
    @Body() body: StarmapDiscoverFieldDto,
  ): Promise<StarmapOperationResultDto> {
    const discovered = await this.explorationService.discoverField({
      userId: req.user.sub,
      layerId: body.layerId,
      cx: body.cx,
      cy: body.cy,
      radius: body.radius,
      level: body.level as any,
      source: body.source,
    });
    return { created: discovered };
  }

  @Post('admin/exploration/discover-all')
  @UseGuards(AdminGuard)
  async adminDiscoverAll(
    @Req() req: { user: { sub: number } },
    @Body() body: { layerId: number; userId?: number },
  ): Promise<StarmapOperationResultDto> {
    const layer = await this.starmapService.getLayerById(body.layerId);
    const targetUserId = body.userId ?? req.user.sub;
    const created = await this.explorationService.discoverAllForAdmin(
      targetUserId,
      body.layerId,
      layer.width,
      layer.height,
    );
    return { created };
  }

  @Get('admin/field-types')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  getAdminFieldTypes(): Promise<StarmapFieldTypeDto[]> {
    return this.starmapAdminService.listFieldTypes();
  }

  @Post('admin/field-types/ensure-defaults')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  ensureDefaultFieldTypes(): Promise<StarmapFieldTypeDto[]> {
    return this.starmapAdminService.ensureDefaultFieldTypes();
  }

  @Get('admin/system-types')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  getAdminSystemTypes(): StarmapSystemTypeOptionDto[] {
    return this.starmapAdminService.listSystemTypes();
  }

  @Post('admin/layers')
  @UseGuards(AdminGuard)
  createLayer(
    @Body()
    body: StarmapCreateLayerDto,
  ): Promise<StarmapLayerDto> {
    return this.starmapAdminService.createLayer(body);
  }

  @Post('admin/default-star-wars-galaxy')
  @UseGuards(AdminGuard)
  initializeDefaultStarWarsGalaxy(): Promise<DefaultStarWarsGalaxySeedResultDto> {
    return this.starmapAdminService.initializeDefaultStarWarsGalaxy();
  }

  @Post('admin/world-reset/tactical')
  @UseGuards(AdminGuard)
  worldResetTactical(
    @Body() body: StarmapWorldResetTacticalDto,
  ): Promise<StarmapWorldResetTacticalResultDto> {
    return this.starmapAdminService.worldResetTactical(body);
  }

  @Delete('admin/layers/:id')
  @UseGuards(AdminGuard)
  deleteLayer(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StarmapOperationResultDto> {
    return this.starmapAdminService.deleteLayer(id);
  }

  @Post('admin/layers/:id/initialize-grid')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  initializeLayerGrid(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: StarmapInitializeGridDto,
  ): Promise<StarmapOperationResultDto> {
    return this.starmapAdminService.initializeLayerGrid(id, body);
  }

  @Post('admin/layers/:id/apply-star-wars-preset')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  applyStarWarsPreset(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ApplyStarWarsPresetOptionsDto = {},
  ): Promise<ApplyStarWarsPresetResultDto> {
    return this.starmapAdminService.applyStarWarsPreset(id, body);
  }

  @Post('admin/layers/:id/generate-tactical-galaxy')
  @UseGuards(AdminGuard)
  generateTacticalGalaxy(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: StarmapGenerateTacticalGalaxyDto = {},
  ): Promise<StarmapGenerateTacticalGalaxyResultDto> {
    return this.starmapAdminService.generateTacticalGalaxy(id, body);
  }

  @Post('admin/layers/:id/generate-systems')
  @UseGuards(AdminGuard)
  generateSystemsForLayer(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: StarmapGenerateSystemsDto,
  ): Promise<StarmapOperationResultDto> {
    return this.starmapAdminService.generateSystemsForLayer(id, body.limit);
  }

  @Post('admin/sectors/fill')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  fillSector(
    @Body()
    body: StarmapFillSectorDto,
  ): Promise<StarmapOperationResultDto> {
    return this.starmapAdminService.bulkUpdateSectorFields(body);
  }

  @Post('admin/systems')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  createSystem(
    @Body()
    body: StarmapCreateSystemDto,
  ): Promise<StarmapSystemListItemDto> {
    return this.starmapAdminService.createStarSystem(body);
  }

  @Patch('admin/systems/:id/database-catalog')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  setSystemDatabaseCatalog(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: StarmapUpdateSystemCatalogDto,
  ) {
    return this.starmapAdminService.setSystemDatabaseCatalog(id, body?.inDatabaseCatalog);
  }

  @Post('admin/systems/:id/regenerate-swu-test')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  regenerateSwuTestSystem(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StarmapOperationResultDto> {
    return this.starmapAdminService.regenerateSwuTestSystem(id);
  }

  @Post('admin/celestial-objects/set-empty-to-swu')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  setEmptyPlanetsToSwu(): Promise<StarmapSetEmptyToSwuResultDto> {
    return this.starmapAdminService.setEmptyPlanetsToSwu();
  }

  @Post('admin/celestial-objects/set-empty-to-stu')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  setEmptyPlanetsToStu(): Promise<StarmapSetEmptyToStuResultDto> {
    return this.starmapAdminService.setEmptyPlanetsToStu();
  }

  @Post('admin/celestial-objects/reset-uninhabited')
  @UseGuards(AdminGuard)
  resetUninhabitedColonies(): Promise<StarmapResetUninhabitedResultDto> {
    return this.starmapAdminService.resetUninhabitedColonies();
  }

  @Post('admin/systems/:id/initialize-grid')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  initializeSystemGrid(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: StarmapInitializeGridDto,
  ): Promise<StarmapOperationResultDto> {
    return this.starmapAdminService.initializeSystemGrid(id, body);
  }

  @Post('admin/systems/:id/regenerate')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  regenerateSystem(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: StarmapRegenerateSystemDto,
  ): Promise<StarmapOperationResultDto> {
    return this.starmapAdminService.regenerateSystem(id, body);
  }

  @Patch('admin/fields/:id')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  updateGalaxyField(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: StarmapUpdateGalaxyFieldDto,
  ): Promise<StarmapGalaxyFieldDto> {
    return this.starmapAdminService.updateGalaxyField(id, body);
  }

  @Patch('admin/system-fields/:id')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  updateSystemField(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: StarmapUpdateSystemFieldDto,
  ): Promise<StarmapSystemFieldDto> {
    return this.starmapAdminService.updateSystemField(id, body);
  }

  @Patch('admin/celestial-objects/:id')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  updateCelestialObject(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: StarmapUpdateCelestialObjectDto,
  ): Promise<StarmapCelestialObjectDto> {
    return this.starmapAdminService.updateCelestialObject(id, body);
  }

  // --- Bulk Edit ---

  @Patch('admin/galaxy-fields/bulk')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  bulkEditFields(
    @Body() body: StarmapBulkEditFieldsDto,
  ): Promise<StarmapOperationResultDto> {
    return this.starmapAdminService.bulkEditFields(body);
  }

  // --- Layer Overview ---

  @Get('admin/layers/:id/overview')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  getLayerOverview(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StarmapLayerOverviewDto> {
    return this.starmapAdminService.getLayerOverview(id);
  }

  // --- Map Regions CRUD ---

  @Get('admin/layers/:id/regions')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  listRegions(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StarmapMapRegionDto[]> {
    return this.starmapAdminService.listRegions(id);
  }

  @Post('admin/regions')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  createRegion(
    @Body() body: StarmapCreateMapRegionDto,
  ): Promise<StarmapMapRegionDto> {
    return this.starmapAdminService.createRegion(body);
  }

  @Patch('admin/regions/:id')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  updateRegion(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: StarmapUpdateMapRegionDto,
  ): Promise<StarmapMapRegionDto> {
    return this.starmapAdminService.updateRegion(id, body);
  }

  @Delete('admin/regions/:id')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  deleteRegion(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StarmapOperationResultDto> {
    return this.starmapAdminService.deleteRegion(id);
  }

  // --- Border Types CRUD ---

  @Get('admin/border-types')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  listBorderTypes(): Promise<StarmapBorderTypeDto[]> {
    return this.starmapAdminService.listBorderTypes();
  }

  @Post('admin/border-types')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  createBorderType(
    @Body() body: StarmapCreateBorderTypeDto,
  ): Promise<StarmapBorderTypeDto> {
    return this.starmapAdminService.createBorderType(body);
  }

  @Patch('admin/border-types/:id')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  updateBorderType(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: StarmapUpdateBorderTypeDto,
  ): Promise<StarmapBorderTypeDto> {
    return this.starmapAdminService.updateBorderType(id, body);
  }

  @Delete('admin/border-types/:id')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  deleteBorderType(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StarmapOperationResultDto> {
    return this.starmapAdminService.deleteBorderType(id);
  }

  // --- Wormholes ---

  @Get('admin/layers/:id/wormholes')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  listWormholes(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StarmapWormholeDto[]> {
    return this.wormholeService.listForLayer(id);
  }

  @Post('admin/wormholes')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  createWormhole(
    @Body() body: StarmapCreateWormholeDto,
  ): Promise<StarmapWormholeDto> {
    return this.wormholeService.create(body);
  }

  @Delete('admin/wormholes/:id')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  deleteWormhole(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StarmapOperationResultDto> {
    return this.wormholeService.delete(id).then(() => ({ deleted: true }));
  }

  @Patch('admin/wormholes/:id/toggle')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  toggleWormhole(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { isActive: boolean },
  ): Promise<StarmapWormholeDto> {
    return this.wormholeService.toggle(id, body.isActive);
  }

  // --- Influence Areas ---

  @Get('layers/:layerId/influence/:sectorX/:sectorY')
  async getInfluenceInSector(
    @Param('layerId', ParseIntPipe) layerId: number,
    @Param('sectorX', ParseIntPipe) sectorX: number,
    @Param('sectorY', ParseIntPipe) sectorY: number,
    @Req() req: { user: { sub: number; isAdmin?: boolean; permissions?: string[] } },
  ): Promise<StarmapInfluenceAreaDto[]> {
    const layer = await this.starmapService.getLayerById(layerId);
    const minX = sectorX * layer.sectorSize + 1;
    const maxX = Math.min((sectorX + 1) * layer.sectorSize, layer.width);
    const minY = sectorY * layer.sectorSize + 1;
    const maxY = Math.min((sectorY + 1) * layer.sectorSize, layer.height);
    const influences = await this.influenceService.getInfluenceInSector(
      layerId,
      minX,
      maxX,
      minY,
      maxY,
    );
    if (this.bypassFog(req.user)) return influences;
    const explored = await this.starmapQueryService.getExploredSectorFields(
      req.user.sub,
      layerId,
      sectorX,
      sectorY,
      this.explorationService,
    );
    const exploredCells = new Set(
      explored.fields
        .filter((field) => field.explorationLevel !== 'UNKNOWN')
        .map((field) => `${field.cx}:${field.cy}`),
    );
    return influences.filter((area) => exploredCells.has(`${area.cx}:${area.cy}`));
  }

  @Post('admin/layers/:id/recalculate-influence')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  async recalculateInfluence(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      sources?: Array<{
        sourceType: string;
        sourceId: number;
        cx: number;
        cy: number;
        radius: number;
        strength: number;
      }>;
    },
  ): Promise<StarmapOperationResultDto> {
    const sources = (body.sources ?? []).map((s) => ({
      ...s,
      sourceType: s.sourceType as any,
      layerId: id,
    }));
    const created = await this.influenceService.calculateInfluenceForLayer(
      id,
      sources,
    );
    return { created };
  }

  @Get('admin/layers/:id/export')
  @UseGuards(PermissionGuard)
  @RequirePermission(Permission.MAP_EDITOR)
  exportLayer(@Param('id', ParseIntPipe) id: number) {
    return this.starmapAdminService.exportLayer(id);
  }

  @Post('admin/layers/import')
  @UseGuards(AdminGuard)
  importLayer(@Body() body: any) {
    return this.starmapAdminService.importLayer(body);
  }
}
