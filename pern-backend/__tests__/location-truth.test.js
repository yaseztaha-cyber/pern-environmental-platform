const openaq = require('../services/sources/openaq-source');
const waqi = require('../services/sources/waqi-source');
const cams = require('../services/sources/cams-source');
const aiClient = require('../services/ai-confidence-client');

describe('B6 location truth — no silent Cairo substitutions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('OpenAQ fetchLatest simulates neutral values without a location', async () => {
    const data = await openaq.fetchLatest();
    expect(data.simulated).toBe(true);
    // Neutral urban factor 0.5 → pm25 = 15 + 0.5*40 = 35.
    // The old Cairo-biased fallback produced 15 + 0.9*40 = 51.
    expect(data.pm25).toBe(35);
    expect(data.co).toBe(350);
  });

  it('WAQI fetchByCity never claims Cairo coordinates for other cities', async () => {
    const data = await waqi.fetchByCity('Paris');
    expect(data.simulated).toBe(true);
    expect(data.latitude).toBeUndefined();
    expect(data.longitude).toBeUndefined();
    // Neutral simulation, not the 0.9-urban-factor Cairo values.
    expect(data.pm25).toBe(35);
  });

  it('CAMS exposes no coordinate-less fetchLatest (old Cairo hardcode removed)', () => {
    expect(cams.fetchLatest).toBeUndefined();
    expect(typeof cams.fetchByLocation).toBe('function');
  });

  it('AI confidence is skipped for readings without coordinates (never guesses a location)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const result = await aiClient.getConfidence('waqi', { source_id: 'coordless', parameters: { pm25: 30 } });
    expect(result).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(aiClient.getLastError()).toMatch(/coordinates/);
  });

  it('AI confidence still queries with real coordinates and sends them verbatim', async () => {
    aiClient.resetCache();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ score: 88 }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await aiClient.getConfidence('waqi', { source_id: 'got-coords', latitude: 51.5074, longitude: -0.1278 });
    expect(result.score).toBe(88);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.latitude).toBe(51.5074);
    expect(body.longitude).toBe(-0.1278);
  });
});
