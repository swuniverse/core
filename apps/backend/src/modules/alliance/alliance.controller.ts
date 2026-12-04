import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RequiresGameAccess } from '../game-status/game-status.guard';
import type {
  CreateForumBoardRequest,
  CreateForumPostRequest,
  CreateForumTopicRequest,
  FoundAllianceRequest,
  ProposeAllianceRelationshipChangeRequest,
  RenameForumBoardRequest,
  RenameForumTopicRequest,
  SetForumTopicImportantRequest,
  ProposeAllianceRelationshipRequest,
  ProposeSettlerRelationshipRequest,
  CreateAllianceRoleRequest,
  UpdateAllianceRoleRequest,
  UpdateForumPostRequest,
  UpdateAllianceRequest,
} from '@swuniverse/shared';
import { AllianceService } from './alliance.service';
import { ForumService } from './forum.service';
import { MemberOverviewService } from './member-overview.service';

type AuthRequest = { user: { sub: number } };

/** Parses an optional numeric query parameter; absent stays undefined. */
function optionalNumber(value?: string): number | undefined {
  return value === undefined ? undefined : Number(value);
}

@Controller('alliances')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'))
export class AllianceController {
  constructor(
    private readonly allianceService: AllianceService,
    private readonly forumService: ForumService,
    private readonly memberOverview: MemberOverviewService,
  ) {}

  @Get()
  list() {
    return this.allianceService.list();
  }

  @Get('mine')
  mine(@Request() req: AuthRequest) {
    return this.allianceService.getMyAlliance(req.user.sub);
  }

  @Get('diplomacy-graph')
  diplomacyGraph() {
    return this.allianceService.getDiplomacyGraph();
  }

  // Settler (alliance-less player) diplomacy. The acting party is always the
  // requester; no endpoint accepts a sender party from the client.

  @Get('settlers/diplomacy')
  getSettlerDiplomacy(@Request() req: AuthRequest) {
    return this.allianceService.getSettlerDiplomacy(req.user.sub);
  }

  @Get('settlers/counterparties')
  searchSettlerCounterparties(
    @Request() req: AuthRequest,
    @Query('q') query?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.allianceService.searchSettlerCounterparties(
      req.user.sub,
      typeof query === 'string' ? query : undefined,
      typeof cursor === 'string' ? cursor : undefined,
      optionalNumber(limit),
    );
  }

  @Post('settlers/diplomacy/proposals')
  proposeSettlerRelationship(
    @Request() req: AuthRequest,
    @Body() body: ProposeSettlerRelationshipRequest,
  ) {
    return this.allianceService.proposeSettlerRelationship(req.user.sub, {
      recipientPlayerId: body?.recipientPlayerId,
      recipientAllianceId: body?.recipientAllianceId,
      type: body?.type,
      contract: body?.contract,
      permissions: body?.permissions,
    });
  }

  @Post('settlers/alliances/:allianceId/war')
  declareSettlerWarOnAlliance(
    @Request() req: AuthRequest,
    @Param('allianceId', ParseIntPipe) allianceId: number,
  ) {
    return this.allianceService.declareSettlerWarOnAlliance(
      req.user.sub,
      allianceId,
    );
  }

  @Post('settlers/:playerId/war')
  declareSettlerWar(
    @Request() req: AuthRequest,
    @Param('playerId', ParseIntPipe) playerId: number,
  ) {
    return this.allianceService.declareSettlerWar(req.user.sub, playerId);
  }

  @Get('settlers/:playerId/diplomacy')
  settlerPublicDiplomacy(
    @Request() req: AuthRequest,
    @Param('playerId', ParseIntPipe) playerId: number,
  ) {
    return this.allianceService.getPublicSettlerDiplomacy(
      req.user.sub,
      playerId,
    );
  }

  @Get('settlers/:playerId/relationships/:relationshipId/contract')
  settlerRelationshipContract(
    @Param('playerId', ParseIntPipe) playerId: number,
    @Param('relationshipId', ParseIntPipe) relationshipId: number,
  ) {
    return this.allianceService.getPublicSettlerRelationshipContract(
      playerId,
      relationshipId,
    );
  }

  @Get('settlers/:playerId/diplomacy/chronicle')
  settlerDiplomacyChronicle(
    @Request() req: AuthRequest,
    @Param('playerId', ParseIntPipe) playerId: number,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.allianceService.listSettlerDiplomacyChronicle(
      req.user.sub,
      playerId,
      cursor,
      optionalNumber(limit),
    );
  }

  @Post()
  found(@Request() req: AuthRequest, @Body() body: FoundAllianceRequest) {
    return this.allianceService.found(req.user.sub, {
      name: body?.name,
      description: body?.description,
    });
  }

  @Post('leave')
  leave(@Request() req: AuthRequest) {
    return this.allianceService.leave(req.user.sub);
  }

  @Post('applications/:applicationId/accept')
  acceptApplication(
    @Request() req: AuthRequest,
    @Param('applicationId', ParseIntPipe) applicationId: number,
  ) {
    return this.allianceService.acceptApplication(req.user.sub, applicationId);
  }

  @Post('applications/:applicationId/decline')
  declineApplication(
    @Request() req: AuthRequest,
    @Param('applicationId', ParseIntPipe) applicationId: number,
  ) {
    return this.allianceService.declineApplication(req.user.sub, applicationId);
  }

  @Post(':id/relationships/players/:playerId/war')
  declareWarOnSettler(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('playerId', ParseIntPipe) playerId: number,
  ) {
    return this.allianceService.declareWarOnSettler(req.user.sub, id, playerId);
  }

  @Post(':id/relationships/:targetAllianceId/war')
  declareWar(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('targetAllianceId', ParseIntPipe) targetAllianceId: number,
  ) {
    return this.allianceService.declareWar(req.user.sub, id, targetAllianceId);
  }

  // --- Forum ---

  @Get(':id/forum/boards')
  forumBoards(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.forumService.listBoards(req.user.sub, id);
  }

  @Post(':id/forum/boards')
  createForumBoard(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: CreateForumBoardRequest,
  ) {
    return this.forumService.createBoard(req.user.sub, id, {
      name: body?.name,
    });
  }

  @Get(':id/forum/boards/:boardId/topics')
  forumTopics(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('boardId', ParseIntPipe) boardId: number,
    @Query('page') page?: string,
  ) {
    return this.forumService.listTopics(
      req.user.sub,
      id,
      boardId,
      optionalNumber(page),
    );
  }

  @Post(':id/forum/boards/:boardId/topics')
  createForumTopic(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('boardId', ParseIntPipe) boardId: number,
    @Body() body: CreateForumTopicRequest,
  ) {
    return this.forumService.createTopic(req.user.sub, id, boardId, {
      title: body?.title,
      text: body?.text,
    });
  }

  @Get(':id/forum/topics/:topicId')
  forumTopic(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('topicId', ParseIntPipe) topicId: number,
    @Query('page') page?: string,
  ) {
    return this.forumService.getTopic(
      req.user.sub,
      id,
      topicId,
      optionalNumber(page),
    );
  }

  @Post(':id/forum/topics/:topicId/posts')
  createForumPost(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('topicId', ParseIntPipe) topicId: number,
    @Body() body: CreateForumPostRequest,
  ) {
    return this.forumService.createPost(req.user.sub, id, topicId, {
      text: body?.text,
    });
  }

  @Patch(':id/forum/boards/:boardId')
  async renameForumBoard(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('boardId', ParseIntPipe) boardId: number,
    @Body() body: RenameForumBoardRequest,
  ) {
    await this.forumService.renameBoard(req.user.sub, id, boardId, {
      name: body?.name,
    });
  }

  @Delete(':id/forum/boards/:boardId')
  async deleteForumBoard(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('boardId', ParseIntPipe) boardId: number,
  ) {
    await this.forumService.deleteBoard(req.user.sub, id, boardId);
  }

  @Patch(':id/forum/topics/:topicId')
  async renameForumTopic(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('topicId', ParseIntPipe) topicId: number,
    @Body() body: RenameForumTopicRequest,
  ) {
    await this.forumService.renameTopic(req.user.sub, id, topicId, {
      title: body?.title,
    });
  }

  @Put(':id/forum/topics/:topicId/important')
  async setForumTopicImportant(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('topicId', ParseIntPipe) topicId: number,
    @Body() body: SetForumTopicImportantRequest,
  ) {
    await this.forumService.setTopicImportant(
      req.user.sub,
      id,
      topicId,
      body?.important === true,
    );
  }

  @Delete(':id/forum/topics/:topicId')
  async deleteForumTopic(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('topicId', ParseIntPipe) topicId: number,
  ) {
    await this.forumService.deleteTopic(req.user.sub, id, topicId);
  }

  @Delete(':id/forum/posts/:postId')
  async deleteForumPost(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('postId', ParseIntPipe) postId: number,
  ) {
    await this.forumService.deletePost(req.user.sub, id, postId);
  }

  @Patch(':id/forum/posts/:postId')
  updateForumPost(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('postId', ParseIntPipe) postId: number,
    @Body() body: UpdateForumPostRequest,
  ) {
    return this.forumService.updatePost(req.user.sub, id, postId, {
      text: body?.text,
    });
  }

  @Get(':id/chronicle')
  chronicle(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.allianceService.listChronicle(
      req.user.sub,
      id,
      cursor,
      optionalNumber(limit),
    );
  }

  @Get(':id/diplomacy/chronicle')
  diplomacyChronicle(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.allianceService.listDiplomacyChronicle(
      req.user.sub,
      id,
      cursor,
      optionalNumber(limit),
    );
  }

  @Get(':id/diplomacy')
  getDiplomacyManagement(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.allianceService.getDiplomacyManagement(req.user.sub, id);
  }

  @Get(':id/diplomacy/proposals')
  listRelationshipProposals(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.allianceService.listRelationshipProposals(req.user.sub, id);
  }

  @Post(':id/diplomacy/proposals')
  proposeRelationship(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ProposeAllianceRelationshipRequest,
  ) {
    return this.allianceService.proposeRelationship(req.user.sub, id, {
      recipientAllianceId: body?.recipientAllianceId,
      recipientPlayerId: body?.recipientPlayerId,
      type: body?.type,
      contract: body?.contract,
      permissions: body?.permissions,
    });
  }

  @Get(':id/diplomacy/counterparties')
  searchAllianceCounterparties(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Query('q') query?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.allianceService.searchAllianceCounterparties(
      req.user.sub,
      id,
      typeof query === 'string' ? query : undefined,
      typeof cursor === 'string' ? cursor : undefined,
      optionalNumber(limit),
    );
  }

  @Get(':id/diplomacy/changes')
  listRelationshipChangeProposals(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.allianceService.listRelationshipChangeProposals(
      req.user.sub,
      id,
    );
  }

  @Post('relationships/:relationshipId/changes')
  proposeRelationshipChange(
    @Request() req: AuthRequest,
    @Param('relationshipId', ParseIntPipe) relationshipId: number,
    @Body() body: ProposeAllianceRelationshipChangeRequest,
  ) {
    return this.allianceService.proposeRelationshipChange(
      req.user.sub,
      relationshipId,
      { contract: body?.contract, permissions: body?.permissions },
    );
  }

  @Post('diplomacy/changes/:proposalId/accept')
  acceptRelationshipChange(
    @Request() req: AuthRequest,
    @Param('proposalId', ParseIntPipe) proposalId: number,
  ) {
    return this.allianceService.acceptRelationshipChange(
      req.user.sub,
      proposalId,
    );
  }

  @Post('diplomacy/changes/:proposalId/decline')
  declineRelationshipChange(
    @Request() req: AuthRequest,
    @Param('proposalId', ParseIntPipe) proposalId: number,
  ) {
    return this.allianceService.declineRelationshipChange(
      req.user.sub,
      proposalId,
    );
  }

  @Delete('diplomacy/changes/:proposalId')
  withdrawRelationshipChange(
    @Request() req: AuthRequest,
    @Param('proposalId', ParseIntPipe) proposalId: number,
  ) {
    return this.allianceService.withdrawRelationshipChange(
      req.user.sub,
      proposalId,
    );
  }

  @Post('diplomacy/proposals/:proposalId/accept')
  acceptRelationshipProposal(
    @Request() req: AuthRequest,
    @Param('proposalId', ParseIntPipe) proposalId: number,
  ) {
    return this.allianceService.acceptRelationshipProposal(
      req.user.sub,
      proposalId,
    );
  }

  @Post('diplomacy/proposals/:proposalId/decline')
  declineRelationshipProposal(
    @Request() req: AuthRequest,
    @Param('proposalId', ParseIntPipe) proposalId: number,
  ) {
    return this.allianceService.declineRelationshipProposal(
      req.user.sub,
      proposalId,
    );
  }

  @Delete('diplomacy/proposals/:proposalId')
  withdrawRelationshipProposal(
    @Request() req: AuthRequest,
    @Param('proposalId', ParseIntPipe) proposalId: number,
  ) {
    return this.allianceService.withdrawRelationshipProposal(
      req.user.sub,
      proposalId,
    );
  }

  @Delete('relationships/:relationshipId')
  endRelationship(
    @Request() req: AuthRequest,
    @Param('relationshipId', ParseIntPipe) relationshipId: number,
  ) {
    return this.allianceService.endRelationship(req.user.sub, relationshipId);
  }

  @Get(':id/relationships/:relationshipId/contract')
  relationshipContract(
    @Param('id', ParseIntPipe) id: number,
    @Param('relationshipId', ParseIntPipe) relationshipId: number,
  ) {
    return this.allianceService.getPublicRelationshipContract(
      id,
      relationshipId,
    );
  }

  @Get(':id/member-overview')
  memberOverviewOf(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.memberOverview.getOverview(req.user.sub, id);
  }

  @Get(':id/member-overview/colonies/:colonyId/stock')
  colonyStockOf(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('colonyId', ParseIntPipe) colonyId: number,
  ) {
    return this.memberOverview.getColonyStock(req.user.sub, id, colonyId);
  }

  @Get(':id')
  detail(@Request() req: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    return this.allianceService.getDetail(req.user.sub, id);
  }

  @Patch(':id')
  update(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateAllianceRequest,
  ) {
    return this.allianceService.update(req.user.sub, id, {
      name: body?.name,
      description: body?.description,
      homepage: body?.homepage,
      color: body?.color,
      acceptsApplications: body?.acceptsApplications,
    });
  }

  @Delete(':id')
  dissolve(@Request() req: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    return this.allianceService.dissolve(req.user.sub, id);
  }

  @Get(':id/applications')
  listApplications(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.allianceService.listApplications(req.user.sub, id);
  }

  @Post(':id/applications')
  apply(@Request() req: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    return this.allianceService.apply(req.user.sub, id);
  }

  @Delete(':id/applications/mine')
  withdrawApplication(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.allianceService.withdrawApplication(req.user.sub, id);
  }

  @Delete(':id/members/:userId')
  kick(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) userId: number,
  ) {
    return this.allianceService.kick(req.user.sub, id, userId);
  }

  @Get(':id/roles')
  listRoles(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.allianceService.listRoles(req.user.sub, id);
  }

  @Post(':id/roles')
  createRole(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: CreateAllianceRoleRequest,
  ) {
    return this.allianceService.createRole(req.user.sub, id, {
      title: body?.title,
      permissions: body?.permissions,
    });
  }

  @Patch(':id/roles/:roleId')
  updateRole(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('roleId', ParseIntPipe) roleId: number,
    @Body() body: UpdateAllianceRoleRequest,
  ) {
    return this.allianceService.updateRole(req.user.sub, id, roleId, {
      title: body?.title,
      sort: body?.sort,
      permissions: body?.permissions,
    });
  }

  @Delete(':id/roles/:roleId')
  deleteRole(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('roleId', ParseIntPipe) roleId: number,
  ) {
    return this.allianceService.deleteRole(req.user.sub, id, roleId);
  }

  @Put(':id/members/:userId/roles/:roleId')
  assignRole(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) userId: number,
    @Param('roleId', ParseIntPipe) roleId: number,
  ) {
    return this.allianceService.assignRole(req.user.sub, id, userId, roleId);
  }

  @Delete(':id/members/:userId/roles/:roleId')
  unassignRole(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) userId: number,
    @Param('roleId', ParseIntPipe) roleId: number,
  ) {
    return this.allianceService.unassignRole(req.user.sub, id, userId, roleId);
  }

  @Post(':id/members/:userId/promote/:roleId')
  promote(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) userId: number,
    @Param('roleId', ParseIntPipe) roleId: number,
  ) {
    return this.allianceService.promote(req.user.sub, id, userId, roleId);
  }

  @Post(':id/members/:userId/demote')
  demote(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) userId: number,
  ) {
    return this.allianceService.demote(req.user.sub, id, userId);
  }

  @Post(':id/members/:userId/transfer-presidency')
  transferPresidency(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) userId: number,
  ) {
    return this.allianceService.transferPresidency(req.user.sub, id, userId);
  }
}
