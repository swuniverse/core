import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { useAuthStore } from '../stores/auth.store';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  AllianceRelationshipType,
  DiplomacyPartyType,
  AlliancePermission,
  AllianceRole,
  Faction,
  type AllianceDetailDto,
  type AllianceRoleDto,
  type AllianceDiplomacyManagementDto,
  type AllianceMemberActionsDto,
  type AllianceSummaryDto,
} from '@swuniverse/shared';

import { ApiError } from '../services/api';
import type * as ApiModule from '../services/api';
import {
  AllianceApplicationsPage,
  AllianceChroniclePage,
  AllianceDetailPage,
  AllianceDiplomacyPage,
  AllianceEditPage,
  AllianceFoundPage,
  AllianceIndexPage,
  AllianceListPage,
} from './alliances';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  postForm: vi.fn(),
  patch: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof ApiModule>();
  return { ...actual, api: apiMocks };
});

const NO_MEMBER_ACTIONS: AllianceMemberActionsDto = {
  kick: false,
  editRoles: false,
  transferPresidency: false,
};

const role = (
  id: number,
  title: string,
  permissions: AlliancePermission[],
  assign = false,
): AllianceRoleDto => ({
  id,
  title,
  sort: id,
  permissions,
  founder: permissions.includes(AlliancePermission.FOUNDER),
  actions: { edit: false, delete: false, assign },
});
const ROLES = [
  role(1, 'Großadmiral', [AlliancePermission.FOUNDER]),
  role(2, 'Vize-Präsident', [AlliancePermission.SUCCESSOR]),
  role(3, 'Diplomat', [AlliancePermission.DIPLOMATIC]),
];
const memberRole = (r: AllianceRoleDto) => ({
  id: r.id,
  title: r.title,
  sort: r.sort,
});
const PRESET_PERMISSIONS: Record<AllianceRole, AlliancePermission[]> = {
  [AllianceRole.PRESIDENT]: [AlliancePermission.FOUNDER],
  [AllianceRole.VICE]: [AlliancePermission.SUCCESSOR],
  [AllianceRole.DIPLOMAT]: [AlliancePermission.DIPLOMATIC],
  [AllianceRole.NONE]: [],
};

// Alliance list/detail are public seams: member identity includes avatar fallback data.
const summary = (
  overrides: Partial<AllianceSummaryDto> = {},
): AllianceSummaryDto => ({
  id: 1,
  name: 'Rogue Squadron',
  color: '#ff0000',
  faction: Faction.REBEL_ALLIANCE,
  factionName: 'Rebellenallianz',
  memberCount: 2,
  members: [
    {
      userId: 1,
      name: 'Leia',
      avatar: null,
      faction: Faction.REBEL_ALLIANCE,
    },
    {
      userId: 2,
      name: 'Wedge',
      avatar: null,
      faction: Faction.REBEL_ALLIANCE,
    },
  ],
  acceptsApplications: true,
  banner: null,
  foundedAt: '2026-10-01T12:00:00.000Z',
  ...overrides,
});

function detail(overrides: Partial<AllianceDetailDto> = {}): AllianceDetailDto {
  return {
    ...summary(),
    homepage: 'https://rogue.example',
    description: '[b]Wir[/b] fliegen',
    renderedDescription: '[b]Wir[/b] fliegen',
    banner: null,
    roles: ROLES,
    members: [
      {
        userId: 1,
        name: 'Leia',
        avatar: null,
        faction: Faction.REBEL_ALLIANCE,
        roles: [memberRole(ROLES[0])],
        joinedAt: '2026-10-01T12:00:00.000Z',
        actions: NO_MEMBER_ACTIONS,
      },
      {
        userId: 2,
        name: 'Wedge',
        avatar: null,
        faction: Faction.REBEL_ALLIANCE,
        roles: [],
        joinedAt: '2026-10-02T12:00:00.000Z',
        actions: NO_MEMBER_ACTIONS,
      },
    ],
    relationships: [],
    viewer: {
      permissions: null,
      actions: {
        apply: false,
        withdrawApplication: false,
        leave: false,
        editDetails: false,
        manageApplications: false,
        dissolve: false,
        manageDiplomacy: false,
        readForum: false,
        viewMemberOperations: false,
        viewChronicle: false,
        manageBanner: false,
        manageRoles: false,
      },
    },
    ...overrides,
  };
}

function diplomacyManagement(): AllianceDiplomacyManagementDto {
  return {
    capabilities: { create: true },
    targets: [{ id: 2, name: 'Red Squadron', color: null }],
    relationships: [
      {
        relationship: {
          id: 10,
          counterparty: { id: 2, name: 'Red Squadron', color: null },
          type: AllianceRelationshipType.FRIENDSHIP,
          startedAt: '2026-10-01T12:00:00.000Z',
          permissions: { treatAsFriend: true, shareLivePositions: false },
          vassalage: null,
          hasContract: true,
          contract: '[b]Aktiv[/b]',
        },
        change: {
          id: 11,
          relationshipId: 10,
          senderAllianceId: 2,
          recipientAllianceId: 1,
          contract: '[b]Änderung[/b]',
          permissions: { treatAsFriend: true, shareLivePositions: false },
          createdAt: '2026-10-02T12:00:00.000Z',
          direction: 'RECEIVED',
        },
        capabilities: {
          create: false,
          declareWar: false,
          offerPeace: false,
          accept: true,
          decline: true,
          withdraw: false,
          change: true,
          end: true,
        },
      },
    ],
    proposals: [
      {
        proposal: {
          id: 12,
          senderAllianceId: 1,
          recipientAllianceId: 2,
          type: AllianceRelationshipType.ALLIANCE,
          contract: '[b]Gesendet[/b]',
          permissions: { treatAsFriend: true, shareLivePositions: true },
          createdAt: '2026-10-03T12:00:00.000Z',
        },
        counterparty: { id: 3, name: 'Gold Squadron', color: null },
        counterpartyType: DiplomacyPartyType.ALLIANCE,
        direction: 'SENT',
        capabilities: {
          create: false,
          declareWar: false,
          offerPeace: false,
          accept: false,
          decline: false,
          withdraw: true,
          change: false,
          end: false,
        },
      },
      {
        proposal: {
          id: 13,
          senderAllianceId: 2,
          recipientAllianceId: 1,
          type: AllianceRelationshipType.TRADE_AGREEMENT,
          contract: '[b]Empfangen[/b]',
          permissions: { treatAsFriend: true, shareLivePositions: false },
          createdAt: '2026-10-04T12:00:00.000Z',
        },
        counterparty: { id: 7, name: 'Bossk', color: null },
        counterpartyType: DiplomacyPartyType.PLAYER,
        direction: 'RECEIVED',
        capabilities: {
          create: false,
          declareWar: false,
          offerPeace: false,
          accept: true,
          decline: true,
          withdraw: false,
          change: false,
          end: false,
        },
      },
    ],
    permissions: {
      [AllianceRelationshipType.WAR]: {
        treatAsFriend: false,
        shareLivePositions: false,
      },
      [AllianceRelationshipType.PEACE]: {
        treatAsFriend: false,
        shareLivePositions: false,
      },
      [AllianceRelationshipType.FRIENDSHIP]: {
        treatAsFriend: true,
        shareLivePositions: false,
      },
      [AllianceRelationshipType.ALLIANCE]: {
        treatAsFriend: true,
        shareLivePositions: true,
      },
      [AllianceRelationshipType.TRADE_AGREEMENT]: {
        treatAsFriend: true,
        shareLivePositions: false,
      },
      [AllianceRelationshipType.VASSALAGE]: {
        treatAsFriend: true,
        shareLivePositions: false,
      },
    },
  };
}

function withViewer(
  base: AllianceDetailDto,
  role: AllianceRole | null,
  actions: Partial<AllianceDetailDto['viewer']['actions']>,
): AllianceDetailDto {
  return {
    ...base,
    viewer: {
      permissions: role === null ? null : PRESET_PERMISSIONS[role],
      actions: { ...base.viewer.actions, ...actions },
    },
  };
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/alliances" element={<AllianceIndexPage />} />
        <Route path="/alliances/list" element={<AllianceListPage />} />
        <Route path="/alliances/new" element={<AllianceFoundPage />} />
        <Route
          path="/alliances/:id/diplomacy"
          element={<AllianceDiplomacyPage />}
        />
        <Route
          path="/alliances/:id/chronicle"
          element={<AllianceChroniclePage />}
        />
        <Route path="/alliances/:id" element={<AllianceDetailPage />} />
        <Route
          path="/alliances/:id/applications"
          element={<AllianceApplicationsPage />}
        />
        <Route path="/alliances/:id/edit" element={<AllianceEditPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Action buttons are disabled while a previous action is still reloading. */
async function clickWhenEnabled(scope: HTMLElement, name: string) {
  const button = await waitFor(() => {
    const found = within(scope).getByRole('button', {
      name,
    }) as HTMLButtonElement;
    expect(found.disabled).toBe(false);
    return found;
  });
  fireEvent.click(button);
}

function routeGet(routes: Record<string, unknown>) {
  apiMocks.get.mockImplementation((url: string) => {
    if (url in routes) {
      const value = routes[url];
      return value instanceof Error
        ? Promise.reject(value)
        : Promise.resolve(value);
    }
    if (/^\/alliances\/\d+\/depots$/.test(url)) return Promise.resolve([]);
    return Promise.reject(new Error(`Unexpected URL ${url}`));
  });
}

beforeEach(() => {
  for (const mock of Object.values(apiMocks)) mock.mockReset();
  apiMocks.post.mockResolvedValue({});
  apiMocks.postForm.mockResolvedValue({});
  apiMocks.patch.mockResolvedValue({});
  apiMocks.put.mockResolvedValue({});
  apiMocks.delete.mockResolvedValue({});
});

describe('AllianceIndexPage', () => {
  it('opens the own alliance for members', async () => {
    routeGet({
      '/alliances/mine': {
        alliance: { id: 1, name: 'Rogue Squadron', color: null },
      },
      '/alliances/1': detail(),
    });

    renderAt('/alliances');

    expect(
      await screen.findByRole('heading', { name: 'Rogue Squadron' }),
    ).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith('/alliances/1');
    expect(apiMocks.get).not.toHaveBeenCalledWith('/alliances');
  });

  it('opens the alliance list for players without an alliance', async () => {
    routeGet({
      '/alliances/mine': { alliance: null },
      '/alliances': [summary()],
    });

    renderAt('/alliances');

    expect(
      await screen.findByRole('link', { name: 'Rogue Squadron' }),
    ).toBeTruthy();
  });
});

describe('AllianceListPage', () => {
  it('groups open alliances before closed alliances while retaining their list data', async () => {
    routeGet({
      '/alliances': [
        summary({
          id: 2,
          name: 'Black Squadron',
          color: null,
          faction: Faction.GALACTIC_EMPIRE,
          factionName: 'Galaktisches Imperium',
          memberCount: 5,
          acceptsApplications: false,
        }),
        summary(),
      ],
      '/alliances/mine': { alliance: null },
    });

    renderAt('/alliances/list');

    const open = (
      await screen.findByRole('heading', {
        name: 'Offene Allianzen',
      })
    ).parentElement!;
    const closed = screen.getByRole('heading', {
      name: 'Geschlossene Allianzen',
    }).parentElement!;
    expect(
      open.compareDocumentPosition(closed) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const rogue = within(open)
      .getByRole('link', { name: 'Rogue Squadron' })
      .closest('li')!;
    expect(rogue.getAttribute('data-alliance-color')).toBe('#ff0000');
    expect(within(rogue).getByText('Rebellenallianz')).toBeTruthy();
    expect(within(rogue).getByText('2 Mitglieder')).toBeTruthy();
    expect(within(open).queryByText('offen')).toBeNull();
    expect(
      within(open)
        .getByRole('link', { name: 'Rogue Squadron' })
        .getAttribute('href'),
    ).toBe('/alliances/1');

    const black = within(closed)
      .getByRole('link', { name: 'Black Squadron' })
      .closest('li')!;
    expect(within(black).getByText('Galaktisches Imperium')).toBeTruthy();
    expect(within(closed).queryByText('geschlossen')).toBeNull();
    expect(screen.queryByRole('columnheader', { name: 'Aufnahme' })).toBeNull();
  });

  it('links to the global diplomacy graph', async () => {
    routeGet({
      '/alliances': [summary()],
      '/alliances/mine': { alliance: null },
    });

    renderAt('/alliances/list');

    expect(
      (
        await screen.findByRole('link', { name: 'Diplomatische Beziehungen' })
      ).getAttribute('href'),
    ).toBe('/alliances/diplomacy-graph');
  });

  it('shows a banner beside a visible member gallery without reserving space for missing banners', async () => {
    routeGet({
      '/alliances': [
        summary({
          banner: {
            url: '/api/alliances/1/banner?v=1234',
            updatedAt: '1970-01-01T00:00:01.234Z',
          },
        }),
        summary({
          id: 2,
          name: 'Red Squadron',
          color: null,
          members: [
            {
              userId: 3,
              name: 'Luke',
              avatar: null,
              faction: Faction.REBEL_ALLIANCE,
            },
            {
              userId: 4,
              name: 'Han',
              avatar: null,
              faction: Faction.REBEL_ALLIANCE,
            },
          ],
        }),
      ],
      '/alliances/mine': { alliance: null },
    });

    renderAt('/alliances/list');

    const banner = await screen.findByRole('img', {
      name: 'Banner von Rogue Squadron',
    });
    expect(banner.getAttribute('src')).toBe('/api/alliances/1/banner?v=1234');
    expect(banner.closest('a')?.getAttribute('href')).toBe('/alliances/1');
    expect(banner.classList.contains('max-h-[150px]')).toBe(true);
    expect(banner.classList.contains('w-auto')).toBe(true);
    const bannerAndMembers = banner.closest('.sm\\:flex-row');
    expect(bannerAndMembers).not.toBeNull();
    expect(
      within(bannerAndMembers as HTMLElement).getByRole('heading', {
        name: 'Mitglieder',
      }),
    ).toBeTruthy();
    const leia = within(bannerAndMembers as HTMLElement).getByRole('link', {
      name: 'Leia',
    });
    expect(leia).toBeTruthy();
    expect(
      within(bannerAndMembers as HTMLElement).getByRole('link', {
        name: 'Wedge',
      }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('img', { name: 'Banner von Red Squadron' }),
    ).toBeNull();
    expect(screen.queryByTestId('alliance-banner-placeholder-2')).toBeNull();
    expect(leia.querySelector('img')?.getAttribute('src')).toBe(
      '/assets/avatars/alliance-rebel-default.png',
    );
    expect(leia.querySelector('.size-12')).toBeTruthy();
    expect(leia.getAttribute('href')).toBe('/players/1');
    expect(
      screen.getByRole('link', { name: 'Wedge' }).getAttribute('href'),
    ).toBe('/players/2');
    expect(
      screen.getByRole('link', { name: 'Luke' }).getAttribute('href'),
    ).toBe('/players/3');
    expect(screen.getByRole('link', { name: 'Han' }).getAttribute('href')).toBe(
      '/players/4',
    );
  });

  it('omits an empty alliance group', async () => {
    routeGet({
      '/alliances': [summary()],
      '/alliances/mine': { alliance: null },
    });

    renderAt('/alliances/list');

    expect(
      await screen.findByRole('heading', { name: 'Offene Allianzen' }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('heading', { name: 'Geschlossene Allianzen' }),
    ).toBeNull();
    expect(await screen.findByText('/ Allianzen')).toBeTruthy();
    expect(document.title).toBe('Allianzen · Star Wars Universe');
  });

  it('offers founding only to alliance-less players', async () => {
    routeGet({ '/alliances': [], '/alliances/mine': { alliance: null } });
    renderAt('/alliances/list');
    expect(
      (
        await screen.findByRole('link', { name: 'Allianz gründen' })
      ).getAttribute('href'),
    ).toBe('/alliances/new');
  });

  it('links to the own alliance instead of founding', async () => {
    routeGet({
      '/alliances': [summary()],
      '/alliances/mine': {
        alliance: { id: 1, name: 'Rogue Squadron', color: null },
      },
    });
    renderAt('/alliances/list');
    expect(
      (await screen.findByRole('link', { name: 'Meine Allianz' })).getAttribute(
        'href',
      ),
    ).toBe('/alliances/1');
    expect(screen.queryByRole('link', { name: 'Allianz gründen' })).toBeNull();
  });
});

describe('AllianceFoundPage', () => {
  it('founds an alliance and opens its page', async () => {
    routeGet({ '/alliances/1': detail() });
    apiMocks.post.mockResolvedValue({ id: 1 });

    renderAt('/alliances/new');
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Rogue Squadron' },
    });
    fireEvent.change(screen.getByLabelText('Beschreibung'), {
      target: { value: 'Wir fliegen' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gründen' }));

    expect(
      await screen.findByRole('heading', { name: 'Rogue Squadron' }),
    ).toBeTruthy();
    expect(apiMocks.post).toHaveBeenCalledWith('/alliances', {
      name: 'Rogue Squadron',
      description: 'Wir fliegen',
    });
  });

  it('shows the server’s error message', async () => {
    apiMocks.post.mockRejectedValue(
      new ApiError(400, 'Dieser Allianzname ist bereits vergeben'),
    );

    renderAt('/alliances/new');
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Rogue Squadron' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gründen' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Dieser Allianzname ist bereits vergeben',
    );
    expect(await screen.findByText('/ Allianzen / Allianz gründen')).toBeTruthy();
    expect(document.title).toBe('Allianz gründen · Star Wars Universe');
  });
});

describe('AllianceDiplomacyPage', () => {
  it('omits the standalone live-position hint', async () => {
    routeGet({ '/alliances/1/diplomacy': diplomacyManagement() });

    renderAt('/alliances/1/diplomacy');

    expect(await screen.findByText('Aktive Beziehungen')).toBeTruthy();
    expect(
      screen.queryByText(
        'Geteilte Live-Positionen aktiver Partner siehst du auf der Sternenkarte.',
      ),
    ).toBeNull();
    expect(await screen.findByText('/ Allianzen / Allianz / Diplomatieverwaltung')).toBeTruthy();
    expect(document.title).toBe('Diplomatieverwaltung · Star Wars Universe');
  });

  it('renders active state separately from pending changes and uses server-authoritative proposal actions', async () => {
    routeGet({ '/alliances/1/diplomacy': diplomacyManagement() });

    renderAt('/alliances/1/diplomacy');

    expect(await screen.findByText('Aktive Beziehungen')).toBeTruthy();
    expect(screen.getByText('Aktiv')).toBeTruthy();
    expect(screen.getByText('Ausstehende Änderung (empfangen)')).toBeTruthy();
    expect(screen.getByText('Änderung')).toBeTruthy();
    expect(screen.getByText('Gesendet')).toBeTruthy();
    expect(screen.getByText('Empfangen')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Annehmen' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Ablehnen' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Zurückziehen' })).toBeTruthy();
    expect(screen.queryByText(/Beziehungsfreigaben/)).toBeNull();
    expect(screen.queryByText(/Diplomatie-Kern/)).toBeNull();
  });

  it('shows time, rights and linked counterparties like STU', async () => {
    routeGet({ '/alliances/1/diplomacy': diplomacyManagement() });

    renderAt('/alliances/1/diplomacy');

    expect(await screen.findByText('Zeitpunkt')).toBeTruthy();
    expect(screen.getByText('01.10.2026')).toBeTruthy();
    expect(screen.getByText('Rechte')).toBeTruthy();
    expect(
      screen.getByText('Als Freund behandeln', { selector: 'dd' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Red Squadron' }).getAttribute('href'),
    ).toBe('/alliances/2');
    expect(
      screen.getByRole('link', { name: 'Gold Squadron' }).getAttribute('href'),
    ).toBe('/alliances/3');
    expect(
      screen.getByRole('link', { name: 'Bossk' }).getAttribute('href'),
    ).toBe('/players/7');
  });

  it('does not render creation controls when the server denies create capability', async () => {
    const management = diplomacyManagement();
    management.capabilities.create = false;
    routeGet({ '/alliances/1/diplomacy': management });

    renderAt('/alliances/1/diplomacy');

    await screen.findByText('Diplomatieverwaltung');
    expect(
      screen.queryByRole('button', { name: 'Vorschlag senden' }),
    ).toBeNull();
  });

  it('submits a relationship change draft only when the server grants change capability', async () => {
    const management = diplomacyManagement();
    management.relationships[0].change = null;
    routeGet({ '/alliances/1/diplomacy': management });
    renderAt('/alliances/1/diplomacy');

    const changeButton = await screen.findByRole('button', {
      name: 'Änderung vorschlagen',
    });
    fireEvent.submit(changeButton.closest('form')!);

    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith(
        '/alliances/relationships/10/changes',
        {
          contract: '[b]Aktiv[/b]',
          permissions: { treatAsFriend: true, shareLivePositions: false },
        },
      ),
    );
  });

  it('ends an active relationship only when the server grants end capability', async () => {
    const management = diplomacyManagement();
    management.relationships[0].change = null;
    management.relationships[0].capabilities.change = false;
    routeGet({ '/alliances/1/diplomacy': management });
    renderAt('/alliances/1/diplomacy');

    fireEvent.click(await screen.findByRole('button', { name: 'Beenden' }));

    await waitFor(() =>
      expect(apiMocks.delete).toHaveBeenCalledWith(
        '/alliances/relationships/10',
      ),
    );
  });

  it('declares war on an alliance only when the server grants that relationship capability', async () => {
    const management = diplomacyManagement();
    management.relationships[0].change = null;
    management.relationships[0].capabilities = {
      ...management.relationships[0].capabilities,
      declareWar: true,
      accept: false,
      decline: false,
      change: false,
      end: false,
    };
    routeGet({ '/alliances/1/diplomacy': management });
    renderAt('/alliances/1/diplomacy');

    fireEvent.click(
      await screen.findByRole('button', { name: 'Krieg erklären' }),
    );

    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith(
        '/alliances/1/relationships/2/war',
        {},
      ),
    );
  });

  it('offers only permissions allowed for the selected relationship type', async () => {
    routeGet({ '/alliances/1/diplomacy': diplomacyManagement() });
    renderAt('/alliances/1/diplomacy');

    await screen.findByText('Diplomatieverwaltung');
    fireEvent.change(screen.getByLabelText('Beziehungstyp'), {
      target: { value: AllianceRelationshipType.WAR },
    });
    expect(screen.queryByLabelText('Als Freund behandeln')).toBeNull();
    expect(screen.queryByLabelText('Live-Positionen teilen')).toBeNull();

    fireEvent.change(screen.getByLabelText('Beziehungstyp'), {
      target: { value: AllianceRelationshipType.ALLIANCE },
    });

    expect(screen.getByLabelText('Als Freund behandeln')).toBeTruthy();
    expect(screen.getByLabelText('Live-Positionen teilen')).toBeTruthy();
  });

  it('disables affected actions during mutation, reloads authoritative state, and recovers after an error', async () => {
    let loads = 0;
    apiMocks.get.mockImplementation((url: string) => {
      if (url !== '/alliances/1/diplomacy')
        return Promise.reject(new Error(`Unexpected URL ${url}`));
      loads += 1;
      return Promise.resolve(diplomacyManagement());
    });
    let rejectAction: (error: Error) => void = () => undefined;
    apiMocks.post.mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectAction = reject;
        }),
    );

    renderAt('/alliances/1/diplomacy');
    const accept = await screen.findAllByRole('button', { name: 'Annehmen' });
    fireEvent.click(accept[0]);
    expect((accept[0] as HTMLButtonElement).disabled).toBe(true);
    rejectAction(new Error('Server verweigert die Aktion'));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Server verweigert die Aktion',
    );
    expect(
      (
        screen.getAllByRole('button', {
          name: 'Annehmen',
        })[0] as HTMLButtonElement
      ).disabled,
    ).toBe(false);

    apiMocks.post.mockResolvedValueOnce({});
    fireEvent.click(screen.getAllByRole('button', { name: 'Annehmen' })[0]);
    await waitFor(() => expect(loads).toBeGreaterThan(1));
  });
});

describe('AllianceDiplomacyPage with Siedler counterparties', () => {
  const permissions = {
    FRIENDSHIP: { treatAsFriend: true, shareLivePositions: false },
    PEACE: { treatAsFriend: false, shareLivePositions: false },
  } as unknown as AllianceDiplomacyManagementDto['permissions'];

  function withSettlerWar(): AllianceDiplomacyManagementDto {
    const base = diplomacyManagement();
    base.permissions = permissions;
    base.relationships[0].relationship.counterpartyType =
      DiplomacyPartyType.PLAYER;
    base.relationships[0].relationship.counterparty = {
      id: 5,
      name: 'Han',
      color: null,
    };
    base.relationships[0].relationship.type = AllianceRelationshipType.WAR;
    base.relationships[0].capabilities = {
      create: false,
      declareWar: false,
      offerPeace: true,
      accept: false,
      decline: false,
      withdraw: false,
      change: false,
      end: false,
    };
    base.relationships[0].change = null;
    return base;
  }

  it('searches Siedler by name, proposes to the picked player and declares war on them', async () => {
    routeGet({
      '/alliances/1/diplomacy': withSettlerWar(),
      '/alliances/1/diplomacy/counterparties?q=Han': {
        players: [{ id: 5, name: 'Han' }],
        nextCursor: null,
      },
    });
    renderAt('/alliances/1/diplomacy');

    fireEvent.change(await screen.findByLabelText('Siedler suchen'), {
      target: { value: 'Han' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Suchen' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Verhandeln: Han' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Vorschlag senden' }));
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith(
        '/alliances/1/diplomacy/proposals',
        expect.objectContaining({ recipientPlayerId: 5 }),
      ),
    );
    expect(apiMocks.post.mock.calls[0][1]).not.toHaveProperty(
      'recipientAllianceId',
    );

    fireEvent.click(
      await screen.findByRole('button', { name: 'Krieg erklären: Han' }),
    );
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith(
        '/alliances/1/relationships/players/5/war',
        {},
      ),
    );
  });

  it('shows a Siedler counterparty and offers peace to them by player ID', async () => {
    routeGet({ '/alliances/1/diplomacy': withSettlerWar() });
    renderAt('/alliances/1/diplomacy');

    expect(
      await screen.findByRole('heading', { name: 'Han (Siedler): Krieg' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Frieden anbieten' }));
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith(
        '/alliances/1/diplomacy/proposals',
        { recipientPlayerId: 5, type: AllianceRelationshipType.PEACE },
      ),
    );
  });
});

describe('AllianceDetailPage', () => {
  it('shows the faction emblem next to every member like STU', async () => {
    routeGet({ '/alliances/1': detail() });

    renderAt('/alliances/1');

    await screen.findByRole('heading', { name: 'Mitglieder' });
    // Leia under Leitung, Wedge under Mitglieder.
    const icons = screen.getAllByRole('img', { name: 'Rebellenallianz' });
    expect(icons).toHaveLength(2);
    expect(icons[0].getAttribute('src')).toContain(
      'alliance-rebel-default.png',
    );
  });

  it('links to diplomacy management without rendering mutation controls or loading confidential state', async () => {
    routeGet({
      '/alliances/1': withViewer(detail(), AllianceRole.DIPLOMAT, {
        manageDiplomacy: true,
      }),
    });

    renderAt('/alliances/1');

    const links = await screen.findAllByRole('link', {
      name: 'Diplomatieverwaltung',
    });
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('/alliances/1/diplomacy');
    expect(screen.queryByLabelText('Zielallianz')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Krieg erklären' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Vorschlag senden' }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Änderung vorschlagen' }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Beziehung beenden' }),
    ).toBeNull();
    expect(apiMocks.get).not.toHaveBeenCalledWith(
      '/alliances/1/diplomacy/proposals',
    );
    expect(apiMocks.get).not.toHaveBeenCalledWith(
      '/alliances/1/diplomacy/changes',
    );
  });

  it('links the forum only when the server grants readForum', async () => {
    routeGet({
      '/alliances/1': withViewer(detail(), AllianceRole.NONE, {
        readForum: true,
      }),
    });
    const first = renderAt('/alliances/1');
    const link = await screen.findByRole('link', { name: 'Forum' });
    expect(link.getAttribute('href')).toBe('/alliances/1/forum');
    first.unmount();

    routeGet({ '/alliances/1': detail() });
    renderAt('/alliances/1');
    await screen.findByRole('heading', { name: 'Rogue Squadron' });
    expect(screen.queryByRole('link', { name: 'Forum' })).toBeNull();
  });

  it('hides diplomacy management without the server capability', async () => {
    routeGet({ '/alliances/1': detail() });

    renderAt('/alliances/1');

    await screen.findByRole('heading', { name: 'Rogue Squadron' });
    expect(
      screen.queryByRole('link', { name: 'Diplomatieverwaltung' }),
    ).toBeNull();
  });

  it('shows active public relationships and loads their contract on demand', async () => {
    routeGet({
      '/alliances/1': detail({
        relationships: [
          {
            id: 9,
            counterparty: { id: 2, name: 'Red Squadron', color: '#00ff00' },
            type: AllianceRelationshipType.VASSALAGE,
            startedAt: '2026-10-03T12:00:00.000Z',
            permissions: { treatAsFriend: true, shareLivePositions: false },
            vassalage: { lordAllianceId: 1, vassalAllianceId: 2 },
            hasContract: true,
          },
        ],
      }),
      '/alliances/1/relationships/9/contract': {
        relationshipId: 9,
        contract: '[b]Schutzpakt[/b]',
      },
    });

    renderAt('/alliances/1');

    const counterparty = await screen.findByRole('link', {
      name: 'Red Squadron',
    });
    expect(counterparty.getAttribute('href')).toBe('/alliances/2');
    expect(screen.getByText('Vasallenschaft')).toBeTruthy();
    expect(screen.getByText('Lehnsherr von Red Squadron')).toBeTruthy();
    expect(screen.getByText('Als Freund behandeln')).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: 'Vertragswerk anzeigen' }),
    );
    expect(await screen.findByText('Schutzpakt')).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith(
      '/alliances/1/relationships/9/contract',
    );
  });

  it('shows details, BBCode description and members with their titles', async () => {
    routeGet({ '/alliances/1': detail() });

    const { container } = renderAt('/alliances/1');

    expect(
      await screen.findByRole('heading', { name: 'Rogue Squadron' }),
    ).toBeTruthy();
    expect(screen.getByText('Rebellenallianz')).toBeTruthy();
    expect(screen.getByText('01.10.2026')).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: 'https://rogue.example' })
        .getAttribute('href'),
    ).toBe('https://rogue.example');
    expect(container.querySelector('strong')?.textContent).toBe('Wir');
    expect(container.textContent).not.toContain('[b]');
    const leadership = screen.getByRole('heading', {
      name: 'Leitung',
    }).parentElement!;
    const members = screen.getByRole('heading', {
      name: 'Mitglieder',
    }).parentElement!;
    expect(within(leadership).getByRole('link', { name: 'Leia' })).toBeTruthy();
    expect(
      within(leadership).queryByRole('link', { name: 'Wedge' }),
    ).toBeNull();
    expect(within(members).getByRole('link', { name: 'Wedge' })).toBeTruthy();
    expect(within(members).queryByRole('link', { name: 'Leia' })).toBeNull();
    const leia = screen.getByRole('link', { name: 'Leia' }).closest('li')!;
    expect(within(leia).getByText('Großadmiral')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Leia' }).getAttribute('href'),
    ).toBe('/players/1');
    expect(
      screen
        .getByRole('heading', { name: 'Rogue Squadron' })
        .getAttribute('style'),
    ).toContain('color: rgb(255, 0, 0)');
    expect(await screen.findByText('/ Allianzen / Rogue Squadron')).toBeTruthy();
    expect(document.title).toBe('Rogue Squadron · Star Wars Universe');
  });

  it('offers a quick PM to every member except the own account', async () => {
    useAuthStore.setState({ user: { id: 2 } as never });
    routeGet({ '/alliances/1': detail() });

    renderAt('/alliances/1');

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Nachricht an Leia schreiben',
      }),
    );
    expect(screen.getByText(/Empfänger:/).textContent).toContain('(1)');
    expect(
      screen.queryByRole('button', { name: 'Nachricht an Wedge schreiben' }),
    ).toBeNull();
    useAuthStore.setState({ user: null });
  });

  it('links members of the own alliance to the explicit alliance list', async () => {
    routeGet({
      '/alliances/1': withViewer(detail(), AllianceRole.NONE, {}),
    });

    renderAt('/alliances/1');

    expect(
      (await screen.findByRole('link', { name: 'Allianzliste' })).getAttribute(
        'href',
      ),
    ).toBe('/alliances/list');
  });

  it('shows member online status only when the server provides it', async () => {
    routeGet({
      '/alliances/1': detail({
        members: detail().members.map((m) => ({
          ...m,
          online: m.userId === 2,
        })),
      }),
    });
    const first = renderAt('/alliances/1');
    const leia = (await screen.findByRole('link', { name: 'Leia' })).closest(
      'li',
    )!;
    expect(within(leia).getByText('Offline')).toBeTruthy();
    const wedge = screen.getByRole('link', { name: 'Wedge' }).closest('li')!;
    expect(within(wedge).getByText('Online')).toBeTruthy();
    first.unmount();

    routeGet({ '/alliances/1': detail() });
    renderAt('/alliances/1');
    await screen.findByRole('link', { name: 'Leia' });
    expect(screen.queryByText('Online')).toBeNull();
    expect(screen.queryByText('Offline')).toBeNull();
  });

  it('shows the public diplomacy chronicle without confidential proposal data', async () => {
    routeGet({
      '/alliances/1': detail(),
      '/alliances/1/diplomacy/chronicle': {
        entries: [
          {
            id: 7,
            type: 'WAR_DECLARED',
            actor: { userId: 1, name: 'Leia' },
            firstAlliance: { id: 1, name: 'Rogue Squadron' },
            secondAlliance: { id: 2, name: 'Red Squadron' },
            relationship: {
              type: AllianceRelationshipType.WAR,
              vassalage: null,
            },
            occurredAt: '2026-10-03T12:00:00.000Z',
          },
          {
            id: 6,
            type: 'RELATIONSHIP_STARTED',
            actor: { userId: 2, name: 'Wedge' },
            firstAlliance: { id: 1, name: 'Rogue Squadron' },
            secondAlliance: { id: 2, name: 'Red Squadron' },
            relationship: {
              type: AllianceRelationshipType.FRIENDSHIP,
              vassalage: null,
            },
            occurredAt: '2026-10-02T12:00:00.000Z',
          },
        ],
        nextCursor: null,
      },
    });

    renderAt('/alliances/1');

    expect(
      await screen.findByText(/Krieg erklärt: Rogue Squadron – Red Squadron/),
    ).toBeTruthy();
    expect(
      screen.getByText(/Freundschaft begonnen: Rogue Squadron – Red Squadron/),
    ).toBeTruthy();
    expect(screen.getByText(/Leia · 03\.10\.2026/)).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith(
      '/alliances/1/diplomacy/chronicle',
    );
    expect(screen.queryByText('Vertraulicher Vertragsentwurf')).toBeNull();
  });

  it('loads older diplomacy chronicle entries with the returned cursor', async () => {
    routeGet({
      '/alliances/1': detail(),
      '/alliances/1/diplomacy/chronicle': {
        entries: [
          {
            id: 7,
            type: 'WAR_DECLARED',
            actor: { userId: 1, name: 'Leia' },
            firstAlliance: { id: 1, name: 'Rogue Squadron' },
            secondAlliance: { id: 2, name: 'Red Squadron' },
            relationship: {
              type: AllianceRelationshipType.WAR,
              vassalage: null,
            },
            occurredAt: '2026-10-03T12:00:00.000Z',
          },
        ],
        nextCursor: 'older page',
      },
      '/alliances/1/diplomacy/chronicle?cursor=older%20page': {
        entries: [
          {
            id: 6,
            type: 'RELATIONSHIP_STARTED',
            actor: { userId: 2, name: 'Wedge' },
            firstAlliance: { id: 1, name: 'Rogue Squadron' },
            secondAlliance: { id: 2, name: 'Red Squadron' },
            relationship: {
              type: AllianceRelationshipType.FRIENDSHIP,
              vassalage: null,
            },
            occurredAt: '2026-10-02T12:00:00.000Z',
          },
        ],
        nextCursor: null,
      },
    });

    renderAt('/alliances/1');

    await screen.findByText(/Krieg erklärt: Rogue Squadron – Red Squadron/);
    fireEvent.click(
      screen.getByRole('button', { name: 'Ältere Ereignisse laden' }),
    );

    expect(
      await screen.findByText(
        /Freundschaft begonnen: Rogue Squadron – Red Squadron/,
      ),
    ).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith(
      '/alliances/1/diplomacy/chronicle?cursor=older%20page',
    );
    expect(
      screen.queryByRole('button', { name: 'Ältere Ereignisse laden' }),
    ).toBeNull();
  });

  it('does not execute HTML in the description', async () => {
    routeGet({
      '/alliances/1': detail({
        renderedDescription: '<img src=x onerror=alert(1)>',
      }),
    });

    const { container } = renderAt('/alliances/1');

    await screen.findByRole('heading', { name: 'Rogue Squadron' });
    expect(container.querySelector('img[alt^="Banner von"]')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  describe('banner', () => {
    const banner = {
      url: '/api/alliances/1/banner?v=1700000000000',
      updatedAt: '2026-10-01T12:00:00.000Z',
    };
    const manager = (withBanner: boolean) => {
      const d = detail({ banner: withBanner ? banner : null });
      d.viewer.actions.manageBanner = true;
      return d;
    };
    const pngFile = () =>
      new File([new Uint8Array([137, 80, 78, 71])], 'banner.png', {
        type: 'image/png',
      });

    it('shows the banner as a fixed header image', async () => {
      routeGet({ '/alliances/1': detail({ banner }) });

      renderAt('/alliances/1');

      const img = await screen.findByRole('img', {
        name: 'Banner von Rogue Squadron',
      });
      expect(img.getAttribute('src')).toBe(banner.url);
    });

    it('shows neither header nor placeholder image without a banner', async () => {
      routeGet({
        '/alliances/1': detail({
          renderedDescription: 'Hallo  Welt',
          banner: null,
        }),
      });

      const { container } = renderAt('/alliances/1');

      await screen.findByRole('heading', { name: 'Rogue Squadron' });
      expect(container.querySelector('img[alt^="Banner von"]')).toBeNull();
      expect(container.textContent).toContain('Hallo  Welt');
    });

    it('renders the banner placeholder in the description as an image', async () => {
      routeGet({
        '/alliances/1': detail({
          banner,
          renderedDescription: `Vor [img]${banner.url}[/img] Nach`,
        }),
      });

      renderAt('/alliances/1');

      await screen.findByRole('heading', { name: 'Rogue Squadron' });
      // Besides the two faction emblems of the members.
      expect(
        screen
          .getAllByRole('img')
          .filter((img) => img.getAttribute('alt') !== 'Rebellenallianz'),
      ).toHaveLength(2);
      expect(screen.getByText(/Vor/).textContent).not.toContain('[img]');
    });

    it('keeps image tags with foreign or unsafe sources literal', async () => {
      routeGet({
        '/alliances/1': detail({
          renderedDescription:
            '[img]https://evil.example/x.png[/img] [img]javascript:alert(1)[/img]',
        }),
      });

      const { container } = renderAt('/alliances/1');

      await screen.findByRole('heading', { name: 'Rogue Squadron' });
      expect(container.querySelector('img[alt^="Banner von"]')).toBeNull();
      expect(container.textContent).toContain(
        '[img]https://evil.example/x.png[/img]',
      );
    });

    it('offers banner management only when the server allows it', async () => {
      routeGet({ '/alliances/1': detail({ banner }) });
      const { unmount } = renderAt('/alliances/1/edit');
      expect(
        await screen.findByText('Du darfst diese Allianz nicht bearbeiten.'),
      ).toBeTruthy();
      expect(screen.queryByLabelText('Banner hochladen')).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Banner entfernen' }),
      ).toBeNull();
      unmount();

      routeGet({ '/alliances/1': manager(true) });
      renderAt('/alliances/1/edit');
      expect(await screen.findByLabelText('Banner ersetzen')).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'Banner entfernen' }),
      ).toBeTruthy();
    });

    it('offers only upload when managing an alliance without banner', async () => {
      routeGet({ '/alliances/1': manager(false) });

      renderAt('/alliances/1/edit');

      expect(await screen.findByLabelText('Banner hochladen')).toBeTruthy();
      expect(
        screen.queryByRole('button', { name: 'Banner entfernen' }),
      ).toBeNull();
    });

    it('uploads the chosen file as multipart form data and reloads', async () => {
      routeGet({ '/alliances/1': manager(false) });
      renderAt('/alliances/1/edit');
      const input = await screen.findByLabelText('Banner hochladen');

      fireEvent.change(input, { target: { files: [pngFile()] } });

      await waitFor(() => expect(apiMocks.postForm).toHaveBeenCalledTimes(1));
      const [path, form] = apiMocks.postForm.mock.calls[0] as [
        string,
        FormData,
      ];
      expect(path).toBe('/alliances/1/banner');
      expect((form.get('file') as File).name).toBe('banner.png');
      await waitFor(() => expect(apiMocks.get).toHaveBeenCalledTimes(2));
    });

    it('shows the server message when the upload is rejected', async () => {
      apiMocks.postForm.mockRejectedValue(
        new ApiError(400, 'Das Banner darf höchstens 200 KB groß sein'),
      );
      routeGet({ '/alliances/1': manager(true) });
      renderAt('/alliances/1/edit');
      const input = await screen.findByLabelText('Banner ersetzen');

      fireEvent.change(input, { target: { files: [pngFile()] } });

      expect(
        await screen.findByText('Das Banner darf höchstens 200 KB groß sein'),
      ).toBeTruthy();
    });

    it('removes the banner after confirmation and reports failures', async () => {
      apiMocks.delete.mockRejectedValueOnce(
        new ApiError(403, 'Keine Berechtigung'),
      );
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      routeGet({ '/alliances/1': manager(true) });
      renderAt('/alliances/1/edit');

      fireEvent.click(
        await screen.findByRole('button', { name: 'Banner entfernen' }),
      );

      expect(await screen.findByText('Keine Berechtigung')).toBeTruthy();
      expect(apiMocks.delete).toHaveBeenCalledWith('/alliances/1/banner');
    });

    it('shows readable chronicle texts for banner events', async () => {
      const bannerEntry = (id: number, type: string, replaced?: boolean) => ({
        id,
        type,
        actor: { userId: 1, name: 'Leia' },
        subject: null,
        metadata:
          replaced === undefined ? null : { width: 600, height: 150, replaced },
        occurredAt: '2026-10-05T12:00:00.000Z',
      });
      routeGet({
        '/alliances/1': detail(),
        '/alliances/1/chronicle': {
          entries: [
            bannerEntry(3, 'BANNER_REMOVED'),
            bannerEntry(2, 'BANNER_SET', true),
            bannerEntry(1, 'BANNER_SET', false),
          ],
          nextCursor: null,
        },
      });

      renderAt('/alliances/1/chronicle');

      expect(
        await screen.findByText('Leia hat das Banner entfernt'),
      ).toBeTruthy();
      expect(screen.getByText('Leia hat das Banner ersetzt')).toBeTruthy();
      expect(screen.getByText('Leia hat ein Banner gesetzt')).toBeTruthy();
    });
  });

  it('shows no action buttons when the server allows none', async () => {
    routeGet({ '/alliances/1': detail() });

    renderAt('/alliances/1');
    await screen.findByRole('heading', { name: 'Rogue Squadron' });

    for (const name of [
      'Bewerben',
      'Bewerbung zurückziehen',
      'Allianz verlassen',
      'Bearbeiten',
      'Allianz auflösen',
      'Rauswerfen',
    ]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.queryByRole('link', { name: 'Editieren' })).toBeNull();
    expect(screen.queryByText('Bewerbungen')).toBeNull();
    expect(
      screen.queryByRole('link', { name: 'Mitgliederübersicht öffnen' }),
    ).toBeNull();
  });

  it('links the member overview only when the server grants viewMemberOperations', async () => {
    routeGet({
      '/alliances/1': withViewer(detail(), AllianceRole.VICE, {
        viewMemberOperations: true,
      }),
      '/alliances/1/applications': [],
      '/alliances/1/diplomacy/proposals': [],
    });
    renderAt('/alliances/1');
    expect(
      (
        await screen.findByRole('link', { name: 'Mitgliederübersicht öffnen' })
      ).getAttribute('href'),
    ).toBe('/alliances/1/member-overview');
  });

  it('applies and withdraws an application', async () => {
    let current = withViewer(detail(), null, { apply: true });
    apiMocks.get.mockImplementation(() => Promise.resolve(current));
    apiMocks.post.mockImplementation(async () => {
      current = withViewer(detail(), null, { withdrawApplication: true });
      return {};
    });
    apiMocks.delete.mockImplementation(async () => {
      current = withViewer(detail(), null, { apply: true });
      return {};
    });

    renderAt('/alliances/1');
    fireEvent.click(await screen.findByRole('button', { name: 'Bewerben' }));

    fireEvent.click(
      await screen.findByRole('button', { name: 'Bewerbung zurückziehen' }),
    );
    expect(
      await screen.findByRole('button', { name: 'Bewerben' }),
    ).toBeTruthy();
    expect(apiMocks.post).toHaveBeenCalledWith('/alliances/1/applications', {});
    expect(apiMocks.delete).toHaveBeenCalledWith(
      '/alliances/1/applications/mine',
    );
  });

  it('shows the error when applying fails', async () => {
    routeGet({ '/alliances/1': withViewer(detail(), null, { apply: true }) });
    apiMocks.post.mockRejectedValue(
      new ApiError(400, 'Diese Allianz nimmt derzeit keine Bewerbungen an'),
    );

    renderAt('/alliances/1');
    fireEvent.click(await screen.findByRole('button', { name: 'Bewerben' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Diese Allianz nimmt derzeit keine Bewerbungen an',
    );
  });

  describe('management', () => {
    const managed = () =>
      withViewer(
        detail({
          members: [
            {
              userId: 1,
              name: 'Leia',
              avatar: null,
              faction: Faction.REBEL_ALLIANCE,
              roles: [memberRole(ROLES[0])],
              joinedAt: '2026-10-01T12:00:00.000Z',
              actions: NO_MEMBER_ACTIONS,
            },
            {
              userId: 2,
              name: 'Wedge',
              avatar: null,
              faction: Faction.REBEL_ALLIANCE,
              roles: [memberRole(ROLES[1])],
              joinedAt: '2026-10-02T12:00:00.000Z',
              actions: {
                kick: true,
                editRoles: true,
                transferPresidency: true,
              },
            },
            {
              userId: 3,
              name: 'Biggs',
              avatar: null,
              faction: Faction.REBEL_ALLIANCE,
              roles: [],
              joinedAt: '2026-10-03T12:00:00.000Z',
              actions: { ...NO_MEMBER_ACTIONS, kick: true },
            },
          ],
          roles: [
            ROLES[0],
            role(2, 'Vize-Präsident', [AlliancePermission.SUCCESSOR], true),
            role(3, 'Diplomat', [AlliancePermission.DIPLOMATIC], true),
          ],
        }),
        AllianceRole.PRESIDENT,
        { editDetails: true, manageApplications: true, dissolve: true },
      );

    it('shows member administration only on the edit page', async () => {
      routeGet({ '/alliances/1': managed() });

      const detailPage = renderAt('/alliances/1');

      expect(
        await screen.findByRole('link', { name: 'Editieren' }),
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Rauswerfen' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Befördern' })).toBeNull();
      detailPage.unmount();

      renderAt('/alliances/1/edit');

      const wedge = (
        await screen.findByRole('link', { name: 'Wedge' })
      ).closest('li')!;
      expect(
        within(wedge).getByRole('button', { name: 'Rauswerfen' }),
      ).toBeTruthy();
      fireEvent.click(within(wedge).getByRole('button', { name: 'Befördern' }));
      const wedgeRoles = within(wedge).getByRole('group', {
        name: 'Befördern von Wedge',
      });
      // STU: one button per role; the president also offers the founder role.
      expect(
        within(wedgeRoles)
          .getAllByRole('button')
          .map((button) => button.textContent),
      ).toEqual(['Großadmiral', 'Vize-Präsident', 'Diplomat']);
      expect(
        within(wedge).getByRole('button', { name: 'Degradieren' }),
      ).toBeTruthy();

      const biggs = screen.getByRole('link', { name: 'Biggs' }).closest('li')!;
      expect(
        within(biggs)
          .getAllByRole('button')
          .filter(
            (b) => !b.getAttribute('aria-label')?.startsWith('Nachricht an'),
          )
          .map((b) => b.textContent),
      ).toEqual(['Rauswerfen']);
      const leia = screen.getByRole('link', { name: 'Leia' }).closest('li')!;
      expect(
        within(leia)
          .queryAllByRole('button')
          .filter(
            (b) => !b.getAttribute('aria-label')?.startsWith('Nachricht an'),
          ),
      ).toHaveLength(0);
    });

    it('promotes, demotes and transfers like STU', async () => {
      routeGet({ '/alliances/1': managed() });
      vi.spyOn(window, 'confirm').mockReturnValue(true);

      renderAt('/alliances/1/edit');
      const wedge = (
        await screen.findByRole('link', { name: 'Wedge' })
      ).closest('li')!;

      fireEvent.click(within(wedge).getByRole('button', { name: 'Befördern' }));
      fireEvent.click(within(wedge).getByRole('button', { name: 'Diplomat' }));
      await waitFor(() =>
        expect(apiMocks.post).toHaveBeenCalledWith(
          '/alliances/1/members/2/promote/3',
          {},
        ),
      );
      await clickWhenEnabled(wedge, 'Degradieren');
      await waitFor(() =>
        expect(apiMocks.post).toHaveBeenCalledWith(
          '/alliances/1/members/2/demote',
          {},
        ),
      );
      fireEvent.click(within(wedge).getByRole('button', { name: 'Befördern' }));
      await clickWhenEnabled(wedge, 'Großadmiral');
      await waitFor(() =>
        expect(apiMocks.post).toHaveBeenCalledWith(
          '/alliances/1/members/2/promote/1',
          {},
        ),
      );
    });

    it('kicks a member after confirmation', async () => {
      routeGet({ '/alliances/1': managed() });
      const confirm = vi
        .spyOn(window, 'confirm')
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(true);

      renderAt('/alliances/1/edit');
      const biggs = (
        await screen.findByRole('link', { name: 'Biggs' })
      ).closest('li')!;
      await clickWhenEnabled(biggs, 'Rauswerfen');
      expect(apiMocks.delete).not.toHaveBeenCalled();

      await clickWhenEnabled(biggs, 'Rauswerfen');
      await waitFor(() =>
        expect(apiMocks.delete).toHaveBeenCalledWith('/alliances/1/members/3'),
      );
      expect(confirm).toHaveBeenCalledWith(
        'Biggs wirklich aus der Allianz werfen?',
      );
    });

    it('dissolves the alliance only after confirmation', async () => {
      routeGet({
        '/alliances/1': managed(),
        '/alliances/1/applications': [],
        '/alliances': [],
        '/alliances/mine': { alliance: null },
      });
      const confirm = vi
        .spyOn(window, 'confirm')
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(true);

      renderAt('/alliances/1/edit');
      fireEvent.click(
        await screen.findByRole('button', { name: 'Allianz auflösen' }),
      );
      expect(apiMocks.delete).not.toHaveBeenCalled();
      expect(confirm).toHaveBeenCalledWith(
        'Die Allianz Rogue Squadron endgültig auflösen? Alle Mitglieder verlieren ihre Mitgliedschaft.',
      );

      fireEvent.click(screen.getByRole('button', { name: 'Allianz auflösen' }));
      await waitFor(() =>
        expect(apiMocks.delete).toHaveBeenCalledWith('/alliances/1'),
      );
      await waitFor(() =>
        expect(screen.getByText('Allianzen', { selector: 'header span.font-bold' })).toBeTruthy(),
      );
    });

    it('hides dissolve from a vice who may edit', async () => {
      routeGet({
        '/alliances/1': withViewer(detail(), AllianceRole.VICE, {
          editDetails: true,
          manageApplications: true,
          leave: true,
        }),
        '/alliances/1/applications': [],
      });

      renderAt('/alliances/1/edit');

      expect(
        await screen.findByText('Allianz bearbeiten', { selector: 'header span.font-bold' }),
      ).toBeTruthy();
      expect(
        screen.queryByRole('button', { name: 'Allianz auflösen' }),
      ).toBeNull();
      expect(
        screen.getByRole('button', { name: 'Allianz verlassen' }),
      ).toBeTruthy();
    });

    it('links applications instead of rendering them on the alliance page', async () => {
      routeGet({ '/alliances/1': managed() });

      renderAt('/alliances/1');

      const link = await screen.findByRole('link', {
        name: 'Bewerbungen anzeigen',
      });
      expect(link.getAttribute('href')).toBe('/alliances/1/applications');
      expect(apiMocks.get).not.toHaveBeenCalledWith(
        '/alliances/1/applications',
      );
      expect(screen.queryByRole('heading', { name: 'Bewerbungen' })).toBeNull();
    });

    it('lists applications oldest first and accepts or declines them on their page', async () => {
      routeGet({
        '/alliances/1': managed(),
        '/alliances/1/applications': [
          {
            id: 11,
            userId: 8,
            name: 'Luke',
            createdAt: '2026-10-02T08:00:00.000Z',
          },
          {
            id: 12,
            userId: 9,
            name: 'Han',
            createdAt: '2026-10-03T08:00:00.000Z',
          },
        ],
      });

      renderAt('/alliances/1/applications');
      const list = (await screen.findByText('Bewerbungen', { selector: 'header span.font-bold' }))
        .closest('header')!.parentElement!;
      const rows = await within(list).findAllByRole('listitem');
      expect(rows.map((r) => within(r).getByRole('link').textContent)).toEqual([
        'Luke',
        'Han',
      ]);

      fireEvent.click(
        within(rows[0]).getByRole('button', { name: 'Annehmen' }),
      );
      await waitFor(() =>
        expect(apiMocks.post).toHaveBeenCalledWith(
          '/alliances/applications/11/accept',
          {},
        ),
      );
      await clickWhenEnabled(
        within(list).getAllByRole('listitem')[1],
        'Ablehnen',
      );
      await waitFor(() =>
        expect(apiMocks.post).toHaveBeenCalledWith(
          '/alliances/applications/12/decline',
          {},
        ),
      );
      expect(await screen.findByText('/ Allianzen / Rogue Squadron / Bewerbungen')).toBeTruthy();
      expect(document.title).toBe('Bewerbungen · Star Wars Universe');
    });

    it('shows the server error when an action fails', async () => {
      routeGet({ '/alliances/1': managed(), '/alliances/1/applications': [] });
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      apiMocks.delete.mockRejectedValue(
        new ApiError(403, 'Dazu fehlt Dir die Berechtigung'),
      );

      renderAt('/alliances/1/edit');
      const biggs = (
        await screen.findByRole('link', { name: 'Biggs' })
      ).closest('li')!;
      fireEvent.click(
        within(biggs).getByRole('button', { name: 'Rauswerfen' }),
      );

      expect((await screen.findByRole('alert')).textContent).toBe(
        'Dazu fehlt Dir die Berechtigung',
      );
    });

    it('lets a member leave after confirmation', async () => {
      routeGet({
        '/alliances/1': withViewer(detail(), AllianceRole.NONE, {
          leave: true,
        }),
        '/alliances': [],
        '/alliances/mine': { alliance: null },
      });
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      apiMocks.post.mockResolvedValue({ dissolved: false });

      renderAt('/alliances/1/edit');
      fireEvent.click(
        await screen.findByRole('button', { name: 'Allianz verlassen' }),
      );

      await waitFor(() =>
        expect(apiMocks.post).toHaveBeenCalledWith('/alliances/leave', {}),
      );
      await waitFor(() =>
        expect(screen.getByText('Allianzen', { selector: 'header span.font-bold' })).toBeTruthy(),
      );
    });
  });
});

describe('AllianceEditPage', () => {
  const editable = () =>
    withViewer(detail({ color: '#ff0000' }), AllianceRole.VICE, {
      editDetails: true,
      manageApplications: true,
    });

  it('includes the permitted depot stocks in the alliance administration', async () => {
    routeGet({
      '/alliances/1': editable(),
      '/alliances/1/depots': [
        {
          stationId: 7,
          name: 'Depot',
          owner: { id: 2, name: 'Besitzer' },
          locationLabel: 'Basis (2|3)',
          cargoUsed: 9,
          cargoMax: 100,
          cargo: [{ commodityId: 5, name: 'Tibanna-Gas', amount: 9 }],
        },
      ],
    });
    renderAt('/alliances/1/edit');
    await screen.findByText('Besitzer: Besitzer');
    expect(screen.getByText('Tibanna-Gas: 9')).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith('/alliances/1/depots');
  });

  it('offers all permitted administration from the edit page', async () => {
    const alliance = withViewer(
      detail({
        members: [
          detail().members[0],
          {
            ...detail().members[1],
            actions: { ...NO_MEMBER_ACTIONS, kick: true, editRoles: true },
          },
        ],
        roles: [
          ROLES[0],
          role(2, 'Vize-Präsident', [AlliancePermission.SUCCESSOR], true),
        ],
      }),
      AllianceRole.PRESIDENT,
      {
        editDetails: true,
        manageBanner: true,
        leave: true,
        dissolve: true,
      },
    );
    routeGet({ '/alliances/1': alliance });

    renderAt('/alliances/1/edit');

    expect(await screen.findByLabelText('Banner hochladen')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rauswerfen' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Befördern' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Allianz verlassen' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Allianz auflösen' }),
    ).toBeTruthy();
  });

  it('hides detail controls when only another administration capability is granted', async () => {
    routeGet({
      '/alliances/1': withViewer(detail(), AllianceRole.NONE, { leave: true }),
    });

    renderAt('/alliances/1/edit');

    expect(
      await screen.findByRole('button', { name: 'Allianz verlassen' }),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Name')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Speichern' })).toBeNull();
    expect(await screen.findByText('/ Allianzen / Rogue Squadron / Allianz bearbeiten')).toBeTruthy();
    expect(document.title).toBe('Allianz bearbeiten · Star Wars Universe');
  });

  it('saves details and application switch', async () => {
    routeGet({ '/alliances/1': editable() });

    renderAt('/alliances/1/edit');
    const name = await screen.findByLabelText('Name');
    expect((name as HTMLInputElement).value).toBe('Rogue Squadron');

    fireEvent.change(name, { target: { value: 'Renegade Flight' } });
    fireEvent.change(screen.getByLabelText('Homepage'), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByLabelText('Farbe'), { target: { value: '' } });
    fireEvent.click(screen.getByLabelText('Bewerbungen annehmen'));
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));

    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith('/alliances/1', {
        name: 'Renegade Flight',
        description: '[b]Wir[/b] fliegen',
        homepage: '',
        color: '',
        acceptsApplications: false,
      }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Rogue Squadron' }),
    ).toBeTruthy();
  });

  it('shows validation errors and stays on the form', async () => {
    routeGet({ '/alliances/1': editable() });
    apiMocks.patch.mockRejectedValue(
      new ApiError(
        400,
        'Der RGB-Code ist ungültig, erwartet wird z. B. #11ff67',
      ),
    );

    renderAt('/alliances/1/edit');
    fireEvent.change(await screen.findByLabelText('Farbe'), {
      target: { value: '#12' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    });

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Der RGB-Code ist ungültig, erwartet wird z. B. #11ff67',
    );
    expect(screen.getByLabelText('Farbe')).toBeTruthy();
  });

  it('refuses editing without the server’s permission', async () => {
    routeGet({ '/alliances/1': detail() });

    renderAt('/alliances/1/edit');

    expect(
      await screen.findByText('Du darfst diese Allianz nicht bearbeiten.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Speichern' })).toBeNull();
  });

  describe('alliance chronicle', () => {
    const entry = (
      id: number,
      type: string,
      actor: string | null,
      subject: string | null,
      occurredAt: string,
    ) => ({
      id,
      type,
      actor: actor ? { userId: 1, name: actor } : null,
      subject: subject ? { userId: 2, name: subject } : null,
      metadata: null,
      occurredAt,
    });

    it('links the chronicle from the detail page only when the server allows it', async () => {
      const allowed = detail();
      allowed.viewer.actions.viewChronicle = true;
      routeGet({ '/alliances/1': allowed });
      const { unmount } = renderAt('/alliances/1');
      const link = await screen.findByRole('link', { name: 'Chronik lesen' });
      expect(link.getAttribute('href')).toBe('/alliances/1/chronicle');
      unmount();

      routeGet({ '/alliances/1': detail() });
      renderAt('/alliances/1');
      await screen.findByRole('heading', { name: 'Rogue Squadron' });
      expect(screen.queryByRole('link', { name: 'Chronik lesen' })).toBeNull();
    });

    it('shows entries with readable German texts', async () => {
      routeGet({
        '/alliances/1/chronicle': {
          entries: [
            entry(
              4,
              'MEMBER_KICKED',
              'Leia',
              'Biggs',
              '2026-10-04T12:00:00.000Z',
            ),
            entry(3, 'MEMBER_LEFT', 'Han', 'Han', '2026-10-03T12:00:00.000Z'),
            entry(
              2,
              'MEMBER_JOINED',
              'Leia',
              'Han',
              '2026-10-02T12:00:00.000Z',
            ),
            entry(1, 'FOUNDED', 'Leia', null, '2026-10-01T12:00:00.000Z'),
          ],
          nextCursor: null,
        },
      });

      renderAt('/alliances/1/chronicle');

      expect(
        await screen.findByText('Leia hat Biggs aus der Allianz geworfen'),
      ).toBeTruthy();
      expect(screen.getByText('Han hat die Allianz verlassen')).toBeTruthy();
      expect(
        screen.getByText('Leia hat Han in die Allianz aufgenommen'),
      ).toBeTruthy();
      expect(screen.getByText('Leia hat die Allianz gegründet')).toBeTruthy();
      expect(screen.getByText('04.10.2026')).toBeTruthy();
      expect(await screen.findByText('/ Allianzen / Allianz / Allianzchronik')).toBeTruthy();
      expect(document.title).toBe('Allianzchronik · Star Wars Universe');
    });

    it('shows offices, handover and changed details', async () => {
      const withMeta = (
        id: number,
        type: string,
        actor: string | null,
        subject: string | null,
        metadata: Record<string, unknown>,
      ) => ({
        ...entry(id, type, actor, subject, '2026-10-05T12:00:00.000Z'),
        metadata,
      });
      routeGet({
        '/alliances/1': detail(),
        '/alliances/1/chronicle': {
          entries: [
            withMeta(6, 'DETAILS_CHANGED', 'Leia', null, {
              fields: ['name', 'homepage', 'titles'],
              previousName: 'Rogue Squadron',
              newName: 'Renegade Squadron',
            }),
            withMeta(7, 'AUTOMATIC_SUCCESSION', null, 'Wedge', {
              previousPresidentId: 1,
              previousPresidentName: 'Leia',
            }),
            withMeta(5, 'PRESIDENCY_TRANSFERRED', 'Leia', 'Wedge', {
              previousRole: 'VICE',
            }),
            withMeta(4, 'ROLE_CHANGED', 'Leia', 'Biggs', {
              previousRole: 'NONE',
              newRole: 'DIPLOMAT',
            }),
            withMeta(3, 'ROLE_CHANGED', 'Leia', 'Han', {
              previousRole: 'VICE',
              newRole: 'NONE',
            }),
            withMeta(2, 'ROLE_CHANGED', 'Leia', 'Mon', {
              roleTitle: 'Flottenchef',
              assigned: true,
            }),
            withMeta(1, 'PRESIDENCY_TRANSFERRED', 'Wedge', 'Mon', {
              previousRoles: ['Flottenchef', 'Diplomat'],
            }),
          ],
          nextCursor: null,
        },
      });

      renderAt('/alliances/1/chronicle');

      expect(
        await screen.findByText('Leia hat Biggs zum Diplomat ernannt'),
      ).toBeTruthy();
      expect(
        screen.getByText(
          'Wedge ist automatisch Präsident geworden, nachdem Leia ausgeschieden ist',
        ),
      ).toBeTruthy();
      expect(
        screen.getByText('Leia hat Han vom Amt Vize-Präsident abgesetzt'),
      ).toBeTruthy();
      expect(
        screen.getByText('Leia hat Mon die Rolle Flottenchef zugewiesen'),
      ).toBeTruthy();
      expect(
        screen.getByText(
          'Wedge hat die Präsidentschaft an Mon übergeben (zuvor Flottenchef, Diplomat)',
        ),
      ).toBeTruthy();
      expect(
        screen.getByText(
          'Leia hat die Präsidentschaft an Wedge übergeben (zuvor Vize-Präsident)',
        ),
      ).toBeTruthy();
      expect(
        screen.getByText(
          'Leia hat Allianzdetails geändert: Name, Homepage, Amtstitel; Name von „Rogue Squadron“ zu „Renegade Squadron“',
        ),
      ).toBeTruthy();
    });

    it('loads older entries with the returned cursor', async () => {
      routeGet({
        '/alliances/1/chronicle': {
          entries: [
            entry(
              2,
              'MEMBER_JOINED',
              'Leia',
              'Han',
              '2026-10-02T12:00:00.000Z',
            ),
          ],
          nextCursor: 'older page',
        },
        '/alliances/1/chronicle?cursor=older%20page': {
          entries: [
            entry(1, 'FOUNDED', 'Leia', null, '2026-10-01T12:00:00.000Z'),
          ],
          nextCursor: null,
        },
      });

      renderAt('/alliances/1/chronicle');
      await screen.findByText('Leia hat Han in die Allianz aufgenommen');
      fireEvent.click(
        screen.getByRole('button', { name: 'Ältere Einträge laden' }),
      );

      expect(
        await screen.findByText('Leia hat die Allianz gegründet'),
      ).toBeTruthy();
      expect(apiMocks.get).toHaveBeenCalledWith(
        '/alliances/1/chronicle?cursor=older%20page',
      );
      expect(
        screen.queryByRole('button', { name: 'Ältere Einträge laden' }),
      ).toBeNull();
    });

    it('shows an error when the chronicle is not available', async () => {
      apiMocks.get.mockRejectedValue(
        new ApiError(404, 'Die Allianz existiert nicht'),
      );

      renderAt('/alliances/1/chronicle');

      expect(
        await screen.findByText('Die Allianz existiert nicht'),
      ).toBeTruthy();
    });
  });
});

describe('alliance roles (soc-AUD-09b)', () => {
  const P = AlliancePermission;
  const editable = (r: AllianceRoleDto): AllianceRoleDto => ({
    ...r,
    actions: { edit: true, delete: true, assign: true },
  });
  const rolesAlliance = () =>
    withViewer(
      detail({
        roles: [
          ROLES[0],
          editable(role(2, 'Vize-Präsident', [P.SUCCESSOR])),
          role(3, 'Diplomat', [P.DIPLOMATIC]),
          editable(role(4, 'Archivar', [P.VIEW_ALLIANCE_HISTORY])),
        ],
        members: [
          { ...detail().members[0] },
          { ...detail().members[1], roles: [memberRole(ROLES[1])] },
        ],
      }),
      AllianceRole.VICE,
      { manageRoles: true },
    );
  const card = async (title: string) =>
    (await screen.findByRole('listitem', {
      name: `Rolle ${title}`,
    })) as HTMLElement;
  const openRights = async (title: string) => {
    const item = await card(title);
    fireEvent.click(
      within(item).getByRole('button', { name: `Rechte von ${title}` }),
    );
    return item;
  };
  const titles = () =>
    screen
      .getAllByLabelText(/^Titel der Rolle/)
      .map((input) => (input as HTMLInputElement).value);
  const save = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Rollen speichern' }));

  beforeEach(() => {
    apiMocks.patch.mockResolvedValue(undefined);
    apiMocks.delete.mockResolvedValue(undefined);
  });

  it('shows the editor only with MANAGE_JOBS', async () => {
    routeGet({
      '/alliances/1': withViewer(detail(), AllianceRole.NONE, { leave: true }),
    });
    const view = renderAt('/alliances/1/edit');
    expect(
      await screen.findByRole('button', { name: 'Allianz verlassen' }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('heading', { name: 'Allianz Rollen' }),
    ).toBeNull();
    view.unmount();

    routeGet({ '/alliances/1': rolesAlliance() });
    renderAt('/alliances/1/edit');
    expect(
      await screen.findByRole('heading', { name: 'Allianz Rollen' }),
    ).toBeTruthy();
    expect(await card('Vize-Präsident')).toBeTruthy();
  });

  it('locks the founder role and rights the viewer lacks', async () => {
    routeGet({ '/alliances/1': rolesAlliance() });
    renderAt('/alliances/1/edit');

    const founder = await card('Großadmiral');
    expect(
      (
        within(founder).getByLabelText(
          'Titel der Rolle Großadmiral',
        ) as HTMLInputElement
      ).disabled,
    ).toBe(true);
    expect(within(founder).queryAllByRole('button')).toHaveLength(0);

    const diplomat = await card('Diplomat');
    expect(within(diplomat).getByText(/^Gesperrt/)).toBeTruthy();
    expect(
      within(diplomat).queryByRole('button', { name: 'Löschen' }),
    ).toBeNull();

    const vice = await openRights('Vize-Präsident');
    const checkbox = (name: RegExp) =>
      within(vice).getByRole('checkbox', { name }) as HTMLInputElement;
    // Missing own rights are disabled; a set parent includes its children.
    expect(checkbox(/^Diplomat/).disabled).toBe(true);
    expect(within(vice).getAllByText('(fehlt Dir)')).toHaveLength(3);
    expect(checkbox(/^Kann Allianz editieren/).checked).toBe(true);
    expect(checkbox(/^Kann Allianz editieren/).disabled).toBe(true);
  });

  it('sets the parent right when all children are ticked', async () => {
    routeGet({ '/alliances/1': rolesAlliance() });
    renderAt('/alliances/1/edit');

    const archivar = await openRights('Archivar');
    for (const box of within(archivar).getAllByRole('checkbox')) {
      const input = box as HTMLInputElement;
      if (!input.disabled && !input.checked) fireEvent.click(input);
    }
    expect(
      (
        within(archivar).getByRole('checkbox', {
          name: /^Vize/,
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);

    save();
    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith('/alliances/1/roles/4', {
        permissions: [P.SUCCESSOR],
      }),
    );
  });

  it('saves new, changed and deleted roles at once', async () => {
    routeGet({ '/alliances/1': rolesAlliance() });
    apiMocks.post.mockResolvedValue({ id: 9 });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderAt('/alliances/1/edit');

    await card('Vize-Präsident');
    fireEvent.click(
      screen.getByRole('button', { name: 'Neue Rolle hinzufügen' }),
    );
    const fresh = await card('Neue Rolle');
    fireEvent.change(
      within(fresh).getByLabelText('Titel der Rolle Neue Rolle'),
      {
        target: { value: 'Quartiermeister' },
      },
    );
    fireEvent.click(
      within(fresh).getByRole('checkbox', { name: /^Kann Allianzdepots/ }),
    );
    fireEvent.change(
      await screen.findByLabelText('Titel der Rolle Vize-Präsident'),
      { target: { value: 'Admiral' } },
    );
    fireEvent.click(
      within(await card('Archivar')).getByRole('button', { name: 'Löschen' }),
    );
    expect(apiMocks.delete).not.toHaveBeenCalled();

    save();
    await waitFor(() =>
      // New roles go behind all existing sorts.
      expect(apiMocks.patch).toHaveBeenCalledWith('/alliances/1/roles/9', {
        sort: 5,
      }),
    );
    expect(apiMocks.delete).toHaveBeenCalledWith('/alliances/1/roles/4');
    expect(apiMocks.patch).toHaveBeenCalledWith('/alliances/1/roles/2', {
      title: 'Admiral',
    });
    expect(apiMocks.post).toHaveBeenCalledWith('/alliances/1/roles', {
      title: 'Quartiermeister',
      permissions: [P.VIEW_ALLIANCE_STORAGE],
    });
  });

  it('reorders all roles but the founder role, by drag and by keyboard', async () => {
    routeGet({ '/alliances/1': rolesAlliance() });
    renderAt('/alliances/1/edit');

    const archivar = await card('Archivar');
    fireEvent.dragStart(archivar);
    fireEvent.dragOver(await card('Vize-Präsident'));
    fireEvent.dragEnd(archivar);
    expect(titles()).toEqual([
      'Großadmiral',
      'Archivar',
      'Vize-Präsident',
      'Diplomat',
    ]);
    // Dropping on the founder role does not move anything before it.
    fireEvent.dragStart(await card('Diplomat'));
    fireEvent.dragOver(await card('Großadmiral'));
    expect(titles()[0]).toBe('Großadmiral');
    expect(
      screen.queryByRole('button', { name: 'Großadmiral verschieben' }),
    ).toBeNull();

    // The locked diplomat role moves too, like in STU; only its sort is sent.
    fireEvent.keyDown(
      screen.getByRole('button', { name: 'Diplomat verschieben' }),
      { key: 'ArrowUp' },
    );
    expect(titles()).toEqual([
      'Großadmiral',
      'Archivar',
      'Diplomat',
      'Vize-Präsident',
    ]);
    save();
    await waitFor(() =>
      expect(apiMocks.patch.mock.calls).toEqual([
        ['/alliances/1/roles/4', { sort: 2 }],
        ['/alliances/1/roles/2', { sort: 4 }],
      ]),
    );
  });

  it('shows the server’s protection rule error and reloads a partial save', async () => {
    routeGet({ '/alliances/1': rolesAlliance() });
    apiMocks.patch.mockRejectedValueOnce(
      new ApiError(
        403,
        'Du kannst nur Rollen mit Rechten verwalten, die Du selbst besitzt',
      ),
    );
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderAt('/alliances/1/edit');

    fireEvent.click(
      within(await card('Archivar')).getByRole('button', { name: 'Löschen' }),
    );
    fireEvent.change(
      await screen.findByLabelText('Titel der Rolle Vize-Präsident'),
      { target: { value: 'Admiral' } },
    );
    const loads = apiMocks.get.mock.calls.length;
    save();

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Du kannst nur Rollen mit Rechten verwalten, die Du selbst besitzt',
    );
    expect(apiMocks.get.mock.calls.length).toBeGreaterThan(loads);
  });

  it('refuses titles shorter than three characters', async () => {
    routeGet({ '/alliances/1': rolesAlliance() });
    renderAt('/alliances/1/edit');
    fireEvent.change(await screen.findByLabelText('Titel der Rolle Archivar'), {
      target: { value: 'A' },
    });
    save();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Alle Rollenbezeichnungen müssen mindestens 3 Zeichen lang sein',
    );
    expect(apiMocks.patch).not.toHaveBeenCalled();
  });

  it('groups the leadership like STU with role titles', async () => {
    const roles = [
      role(1, 'Großadmiral', [P.FOUNDER]),
      role(2, 'Sprecher', [P.ALLIANCE_LEADERSHIP]),
      role(3, 'Botschafter', [P.DIPLOMATIC]),
      role(4, 'Admiral', [P.SUCCESSOR]),
      role(5, 'Archivar', [P.VIEW_ALLIANCE_HISTORY]),
    ];
    const member = (userId: number, name: string, held: number[]) => ({
      ...detail().members[0],
      userId,
      name,
      roles: roles.filter((r) => held.includes(r.id)).map(memberRole),
    });
    routeGet({
      '/alliances/1': detail({
        roles,
        members: [
          member(1, 'Leia', [1]),
          member(2, 'Wedge', [2, 4]),
          member(3, 'Mon', [3]),
          member(4, 'Biggs', [5]),
        ],
      }),
    });
    renderAt('/alliances/1');

    const leadership = (await screen.findByRole('heading', { name: 'Leitung' }))
      .parentElement!;
    expect(
      within(leadership)
        .getAllByRole('listitem')
        .map(
          (li) =>
            `${within(li).getByRole('link').textContent}:${li.lastChild?.textContent}`,
        ),
    ).toEqual([
      'Leia:Großadmiral',
      'Wedge:Admiral',
      'Mon:Botschafter',
      'Wedge:Sprecher',
    ]);
    const members = screen.getByRole('heading', {
      name: 'Mitglieder',
    }).parentElement!;
    expect(within(members).getByRole('link', { name: 'Biggs' })).toBeTruthy();
    expect(within(members).queryByRole('link', { name: 'Mon' })).toBeNull();
  });
});
