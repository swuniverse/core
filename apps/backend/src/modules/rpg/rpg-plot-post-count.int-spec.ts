import { DataSource } from 'typeorm';
import { connectIntegrationDatabase, createUser, resetDatabase } from '../../testing/integration/database';
import { User } from '../auth/user.entity';
import { HolonetPost, PostCategory } from '../holonet/entities/holonet-post.entity';
import { RpgPlotMember } from './rpg-plot-member.entity';
import { RpgPlot } from './rpg-plot.entity';
import { RpgPlotService } from './rpg-plot.service';

/** soc-AUD-12b: plot list counts non-deleted posts per plot like STU. */
describe('RpgPlotService post counts (PostgreSQL)', () => {
  let source: DataSource;
  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  it('counts only non-deleted posts of each plot', async () => {
    const author = await createUser(source);
    const plots = source.getRepository(RpgPlot);
    const counted = await plots.save({ creatorId: author.id, title: 'Echo Base Rescue', description: '' });
    const empty = await plots.save({ creatorId: author.id, title: 'Quiet Outer Rim', description: '' });
    const post = (deletedAt: Date | null) => ({
      authorId: author.id,
      title: '',
      body: 'Log',
      category: PostCategory.ROLEPLAY,
      plotId: counted.id,
      deletedAt,
    });
    await source.getRepository(HolonetPost).save([post(null), post(null), post(new Date())]);
    const service = new RpgPlotService(
      plots,
      source.getRepository(RpgPlotMember),
      source.getRepository(User),
      {} as never,
      source.getRepository(HolonetPost),
    );

    const list = await service.list();

    expect(list.data.find((plot) => plot.id === counted.id)?.postCount).toBe(2);
    expect(list.data.find((plot) => plot.id === empty.id)?.postCount).toBe(0);
    await expect(service.detail(counted.id)).resolves.toMatchObject({ postCount: 2 });
  });
});
