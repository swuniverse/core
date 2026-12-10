import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { Assets } from 'pixi.js';
import { FullMapCanvas } from './FullMapCanvas';
import { useFullmapEditorStore } from '../../stores/fullmap-editor.store';

const pixi = vi.hoisted(() => ({
  resolveInit: null as (() => void) | null,
  strokes: [] as Array<{ color: number; lines: number[][] }>,
  assetLoads: [] as string[],
  sprites: [] as unknown[],
  scales: [] as number[],
  organicNebulaSprite: vi.fn(),
  featherNebulaSprite: vi.fn(),
  getNebulaCloudPixiTexture: vi.fn(),
}));
vi.mock('../../lib/map-terrain-pixi', async () => ({
  organicNebulaSprite: pixi.organicNebulaSprite,
  featherNebulaSprite: pixi.featherNebulaSprite,
  loadTerrainTexture: (await import('pixi.js')).Assets.load,
}));
vi.mock('../../lib/nebula-cloud-pixi', () => ({
  getNebulaCloudPixiTexture: pixi.getNebulaCloudPixiTexture,
}));

vi.mock('pixi.js', () => {
  class Container {
    children: unknown[] = [];
    position = { set: vi.fn() };
    scale = { set: vi.fn((value: number) => pixi.scales.push(value)) };
    addChild(child: unknown) {
      this.children.push(child);
    }
    addChildAt(child: unknown, index: number) {
      this.children.splice(index, 0, child);
    }
    removeChildren() {
      this.children = [];
    }
  }
  class Graphics {
    visible = true;
    lines: number[][] = [];
    clear() {
      this.lines = [];
      return this;
    }
    rect() {
      return this;
    }
    fill() {
      return this;
    }
    moveTo(x: number, y: number) {
      this.lines.push([x, y]);
      return this;
    }
    lineTo(x: number, y: number) {
      this.lines.push([x, y]);
      return this;
    }
    stroke({ color }: { color: number }) {
      pixi.strokes.push({ color, lines: [...this.lines] });
      return this;
    }
  }
  class Application {
    stage = new Container();
    renderer = { on: vi.fn(), off: vi.fn() };
    canvas = document.createElement('canvas');
    screen = { width: 900, height: 600 };
    init() {
      return new Promise<void>((resolve) => {
        pixi.resolveInit = resolve;
      });
    }
    destroy() {
      this.stage.removeChildren();
    }
  }
  class Sprite {
    position = { set: vi.fn() };
    width = 0;
    height = 0;
    alpha = 1;
    tint = 0xffffff;
    constructor(public texture: unknown) {
      pixi.sprites.push(texture);
    }
  }
  return {
    Application,
    Container,
    Graphics,
    Assets: { load: vi.fn((url: string) => { pixi.assetLoads.push(url); return { url }; }) },
    Sprite,
    Text: class Text {},
    TextStyle: class TextStyle {},
  };
});

describe('FullMapCanvas', () => {
  beforeEach(() => {
    pixi.resolveInit = null;
    pixi.strokes = [];
    pixi.assetLoads = [];
    pixi.sprites = [];
    pixi.organicNebulaSprite.mockClear();
    pixi.featherNebulaSprite.mockClear();
    pixi.getNebulaCloudPixiTexture.mockReset();
    vi.mocked(Assets.load).mockClear();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    useFullmapEditorStore.setState({
      fields: [],
      layers: [{ id: 5, width: 2, height: 2, name: 'Test' }] as never,
      selectedLayerId: 5,
      selectedField: null,
      selectedFieldIds: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads and draws texture PNGs for known galaxy fields while skipping UNKNOWN metadata', async () => {
    const nebula = {
      id: 1,
      cx: 1,
      cy: 1,
      fieldTypeId: 120,
      fieldType: { id: 120, key: 'NEBULA', category: 'nebula', name: 'Nebel' },
      systemTypeId: null,
      nebulaTexture: '/known-nebula.png',
    };
    const spaceHalo = {
      id: 2,
      cx: 2,
      cy: 1,
      fieldTypeId: 1,
      fieldType: { id: 1, key: 'EMPTY_SPACE', category: 'space', name: 'Leer' },
      systemTypeId: null,
      nebulaTexture: '/known-space-halo.png',
    };
    const unknown = {
      ...nebula,
      id: 3,
      cx: 3,
      fieldType: { id: 0, key: 'UNKNOWN', name: 'Unbekannt' },
      nebulaTexture: '/hidden-nebula.png',
    };
    useFullmapEditorStore.setState({ fields: [nebula, spaceHalo, unknown] as never });
    const { unmount } = render(<FullMapCanvas />);

    await act(async () => { pixi.resolveInit?.(); await Promise.resolve(); });
    await waitFor(() => expect(pixi.assetLoads).toContain('/known-nebula.png'));
    await waitFor(() => expect(pixi.assetLoads).toContain('/known-space-halo.png'));
    await waitFor(() => expect(pixi.sprites).toContainEqual({ url: '/known-nebula.png' }));
    expect(pixi.sprites).toContainEqual({ url: '/known-space-halo.png' });
    expect(pixi.assetLoads).not.toContain('/hidden-nebula.png');
    expect(pixi.sprites).not.toContainEqual({ url: '/hidden-nebula.png' });
    expect(pixi.organicNebulaSprite).not.toHaveBeenCalled();
    expect(pixi.featherNebulaSprite).not.toHaveBeenCalled();
    unmount();
  });

  it('draws source and empty-space halos without tile masks and skips unknown sources', async () => {
    const visual = { version: 2, seed: 'editor-cloud', width: 10, height: 10, density: 'RICH' };
    const source = {
      id: 1,
      cx: 1,
      cy: 1,
      fieldTypeId: 120,
      fieldType: { id: 120, key: 'NEBULA', category: 'nebula', name: 'Nebel' },
      systemTypeId: null,
      nebulaVisual: visual,
    };
    const legacyNebula = {
      id: 2,
      cx: 2,
      cy: 1,
      fieldTypeId: 120,
      fieldType: { id: 120, key: 'NEBULA', category: 'nebula', name: 'Altnebel' },
      systemTypeId: null,
    };
    const receiver = {
      id: 3,
      cx: 3,
      cy: 1,
      fieldTypeId: 1,
      fieldType: { id: 1, key: 'EMPTY_SPACE', category: 'space', name: 'Leer' },
      systemTypeId: null,
    };
    const unknown = {
      ...source,
      id: 4,
      cx: 4,
      fieldType: { id: 0, key: 'UNKNOWN', name: 'Unbekannt' },
      nebulaTexture: '/hidden-cloud.png',
    };
    pixi.getNebulaCloudPixiTexture.mockImplementation((_index, x, y) => ({ url: `cloud-${x}-${y}` }));
    useFullmapEditorStore.setState({ fields: [source, legacyNebula, receiver, unknown] as never });
    const { unmount } = render(<FullMapCanvas />);

    await act(async () => { pixi.resolveInit?.(); await Promise.resolve(); });
    await waitFor(() => expect(pixi.getNebulaCloudPixiTexture).toHaveBeenCalledTimes(2));
    expect(pixi.getNebulaCloudPixiTexture).toHaveBeenCalledWith(expect.objectContaining({
      sources: expect.any(Map),
    }), 1, 1);
    expect(pixi.getNebulaCloudPixiTexture).not.toHaveBeenCalledWith(expect.anything(), 2, 1);
    expect(pixi.getNebulaCloudPixiTexture).toHaveBeenCalledWith(expect.anything(), 3, 1);
    expect(pixi.getNebulaCloudPixiTexture).not.toHaveBeenCalledWith(expect.anything(), 4, 1);
    expect(pixi.sprites).toContainEqual({ url: 'cloud-1-1' });
    expect(pixi.sprites).toContainEqual({ url: 'cloud-3-1' });
    expect(pixi.assetLoads).not.toContain('/hidden-cloud.png');
    expect(pixi.organicNebulaSprite).not.toHaveBeenCalled();
    expect(pixi.featherNebulaSprite).toHaveBeenCalledWith(
      expect.anything(), expect.anything(), legacyNebula.fieldType,
      [undefined, receiver.fieldType, undefined, source.fieldType],
    );
    expect(pixi.featherNebulaSprite).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('stops zooming out once the whole layer fits the screen, like STU', async () => {
    // 100 × 100 fields at 30 px on a 900 × 600 screen fit at scale 0.2.
    useFullmapEditorStore.setState({ layers: [{ id: 5, width: 100, height: 100, name: 'Test' }] as never });
    const { container, unmount } = render(<FullMapCanvas />);
    await act(async () => { pixi.resolveInit?.(); await Promise.resolve(); });
    const canvas = container.querySelector('canvas') as HTMLCanvasElement;
    pixi.scales = [];
    for (let i = 0; i < 40; i++) fireEvent.wheel(canvas, { deltaY: 100, clientX: 10, clientY: 10 });
    expect(pixi.scales.length).toBeGreaterThan(0);
    expect(Math.min(...pixi.scales)).toBeCloseTo(0.2);
    unmount();
  });
});
