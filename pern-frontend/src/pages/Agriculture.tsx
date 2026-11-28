import { useState, useEffect } from 'react';
import { apiClient } from '../lib/api-client';
import { useI18n } from '../lib/i18n';
import { PageHeader, Card, Btn, Pill, LoadingState } from '../components/ui';
import { MapContainer, TileLayer, Polygon, Marker, Popup } from 'react-leaflet';
import { Sprout, MapPin, Plus, Trash2, Leaf, Satellite, Droplets, Thermometer } from 'lucide-react';
import L from 'leaflet';

interface AgriField {
  id: string;
  farm_id: string | null;
  name: string;
  boundary_geojson: { type: string; coordinates: number[][][] };
  area_hectares: number;
  crop_type: string | null;
  crop_variety: string | null;
  soil_type: string | null;
  irrigation_method: string | null;
  water_source: string | null;
  owner_org: string;
  current_crop: string | null;
  planting_date: string | null;
  expected_harvest_date: string | null;
}

export default function AgriculturePage() {
  const { t } = useI18n();
  const [fields, setFields] = useState<AgriField[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedField, setSelectedField] = useState<AgriField | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newField, setNewField] = useState({ id: '', name: '', crop_type: '', boundary: '' });
  const [satelliteSearch, setSatelliteSearch] = useState(false);
  const [satelliteResults, setSatelliteResults] = useState<any[]>([]);
  const [ndviData, setNdviData] = useState<any>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [ndviLoading, setNdviLoading] = useState(false);
  const [ndviError, setNdviError] = useState<string | null>(null);
  const [satelliteLoading, setSatelliteLoading] = useState(false);
  const [satDateRange, setSatDateRange] = useState({ start: '', end: '', maxCloud: '20' });

  useEffect(() => {
    loadFields();
  }, []);

  async function loadFields() {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.get<any[]>('/agriculture/fields');
      setFields(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load fields');
    } finally {
      setLoading(false);
    }
  }

  async function createField() {
    if (!newField.id || !newField.name || !newField.boundary) {
      alert('ID, name, and boundary GeoJSON are required');
      return;
    }
    try {
      const boundary = JSON.parse(newField.boundary);
      await apiClient.post('/agriculture/fields', {
        id: newField.id,
        name: newField.name,
        boundary_geojson: boundary,
        crop_type: newField.crop_type || null,
      });
      setShowCreate(false);
      setNewField({ id: '', name: '', crop_type: '', boundary: '' });
      loadFields();
    } catch (e: any) {
      alert(e?.message || 'Failed to create field');
    }
  }

  async function searchSatellite() {
    if (!selectedField?.id) return;
    setSatelliteLoading(true);
    try {
      const params = new URLSearchParams({
        fieldId: selectedField.id,
        startDate: satDateRange.start || '2024-01-01',
        endDate: satDateRange.end || '2024-12-31',
        maxCloud: satDateRange.maxCloud || '20',
      });
      const data = await apiClient.get<any>(`/agriculture/satellite/search?${params}`);
      setSatelliteResults(data.acquisitions || []);
    } catch (e: any) {
      setSatelliteResults([]);
    } finally {
      setSatelliteLoading(false);
    }
  }

  async function loadProducts(fieldId: string) {
    try {
      const data = await apiClient.get<any[]>(`/agriculture/fields/${fieldId}/products`);
      setProducts(Array.isArray(data) ? data : []);
      if (data.length > 0) setSelectedProductId(data[0].id);
    } catch {
      setProducts([]);
    }
  }

  async function loadNDVI(productId: string) {
    setNdviLoading(true);
    setNdviError(null);
    setNdviData(null);
    try {
      const data = await apiClient.get<any>(`/agriculture/satellite/products/${productId}/png`);
      setNdviData(data);
    } catch (e: any) {
      setNdviError(e?.message || 'Failed to load NDVI raster');
    } finally {
      setNdviLoading(false);
    }
  }

  async function deleteField(id: string) {
    if (!confirm('Delete this field?')) return;
    try {
      await apiClient.delete(`/agriculture/fields/${id}`);
      setSelectedField(null);
      loadFields();
    } catch (e: any) {
      alert(e?.message || 'Failed to delete field');
    }
  }

  // Convert GeoJSON polygon to Leaflet lat/lng array
  function geoJsonToLatLngs(geojson: { coordinates: number[][][] }): [number, number][] {
    if (!geojson?.coordinates?.[0]) return [];
    return geojson.coordinates[0].map(c => [c[1], c[0]] as [number, number]);
  }

  // Calculate center of polygon
  function polygonCenter(coords: [number, number][]): [number, number] {
    if (coords.length === 0) return [0, 0];
    const lat = coords.reduce((s, c) => s + c[0], 0) / coords.length;
    const lng = coords.reduce((s, c) => s + c[1], 0) / coords.length;
    return [lat, lng];
  }

  if (loading) return <LoadingState label={t('agriculture.loading', 'Loading agricultural data...')} />;

  return (
    <div className="max-w-[1400px] mx-auto space-y-6">
      <PageHeader
        title={t('agriculture.title', 'Agriculture Intelligence')}
        subtitle={t('agriculture.subtitle', 'Satellite-based agricultural monitoring and crop analysis')}
        right={
          <Btn variant="primary" onClick={() => setShowCreate(!showCreate)}>
            <Plus size={14} /> {t('agriculture.addField', 'Add Field')}
          </Btn>
        }
      />

      {error && (
        <Card className="border-red-500/30 bg-red-500/5">
          <div className="text-red-400 text-sm">{error}</div>
        </Card>
      )}

      {/* Create field form */}
      {showCreate && (
        <Card>
          <div className="font-semibold mb-3 flex items-center gap-2">
            <Sprout size={16} /> {t('agriculture.newField', 'Register New Field')}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
            <input
              placeholder={t('agriculture.fieldId', 'Field ID')}
              value={newField.id}
              onChange={e => setNewField({ ...newField, id: e.target.value })}
              className="px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-sm"
            />
            <input
              placeholder={t('agriculture.fieldName', 'Field Name')}
              value={newField.name}
              onChange={e => setNewField({ ...newField, name: e.target.value })}
              className="px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-sm"
            />
            <input
              placeholder={t('agriculture.cropType', 'Crop Type (e.g., wheat, corn)')}
              value={newField.crop_type}
              onChange={e => setNewField({ ...newField, crop_type: e.target.value })}
              className="px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-sm"
            />
          </div>
          <textarea
            placeholder={t('agriculture.boundaryGeoJson', 'Boundary GeoJSON (Polygon)')}
            value={newField.boundary}
            onChange={e => setNewField({ ...newField, boundary: e.target.value })}
            className="w-full px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-sm font-mono h-24 mb-3"
          />
          <div className="flex gap-2">
            <Btn variant="primary" onClick={createField}>{t('agriculture.create', 'Create Field')}</Btn>
            <Btn variant="ghost" onClick={() => setShowCreate(false)}>{t('agriculture.cancel', 'Cancel')}</Btn>
          </div>
        </Card>
      )}

      {/* Fields list + Map */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Fields list */}
        <div className="lg:col-span-1 space-y-3">
          <div className="text-sm font-semibold text-[var(--text-secondary)]">
            {t('agriculture.registeredFields', 'Registered Fields')} ({fields.length})
          </div>
          {fields.length === 0 ? (
            <Card className="text-center py-8 text-[var(--text-disabled)]">
              <Sprout size={32} className="mx-auto mb-2 opacity-50" />
              <div className="text-sm">{t('agriculture.noFields', 'No fields registered yet')}</div>
              <div className="text-xs mt-1">{t('agriculture.noFieldsHint', 'Click "Add Field" to register your first agricultural field')}</div>
            </Card>
          ) : (
            fields.map(field => (
              <Card
                key={field.id}
                className={`cursor-pointer transition-all ${selectedField?.id === field.id ? 'ring-1 ring-[var(--emerald)]' : 'hover:bg-[var(--surface)]'}`}
                onClick={() => { setSelectedField(field); loadProducts(field.id); }}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium text-sm">{field.name}</div>
                    <div className="text-xs text-[var(--text-tertiary)]">
                      {field.crop_type || t('agriculture.noCrop', 'No crop set')} · {field.area_hectares ? Number(field.area_hectares).toFixed(2) + ' ha' : '—'}
                    </div>
                  </div>
                  <button
                    onClick={(e) => { e.stopPropagation(); deleteField(field.id); }}
                    className="p-1 rounded hover:bg-red-500/20 text-red-400"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                {field.crop_type && (
                  <div className="mt-2 flex items-center gap-2">
                    <Pill tone="emerald">{field.crop_type}</Pill>
                    {field.irrigation_method && <Pill tone="cyan">{field.irrigation_method}</Pill>}
                  </div>
                )}
              </Card>
            ))
          )}
        </div>

        {/* Map */}
        <div className="lg:col-span-2">
          <Card className="h-[500px] p-0 overflow-hidden">
            <MapContainer
              center={[30.5, 31.5]}
              zoom={5}
              className="h-full w-full"
              scrollWheelZoom={true}
            >
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution='&copy; OpenStreetMap'
              />
              {fields.map(field => {
                const coords = geoJsonToLatLngs(field.boundary_geojson);
                if (coords.length === 0) return null;
                const center = polygonCenter(coords);
                return (
                  <Polygon
                    key={field.id}
                    positions={coords}
                    pathOptions={{
                      color: selectedField?.id === field.id ? '#10b981' : '#6366f1',
                      fillColor: selectedField?.id === field.id ? '#10b981' : '#6366f1',
                      fillOpacity: 0.2,
                      weight: 2,
                    }}
                    eventHandlers={{ click: () => { setSelectedField(field); loadProducts(field.id); } }}
                  />
                );
              })}
            </MapContainer>
          </Card>
        </div>
      </div>

      {/* Selected field detail */}
      {selectedField && (
        <Card>
          <div className="flex items-center justify-between mb-4">
            <div className="font-semibold text-lg flex items-center gap-2">
              <Sprout size={18} /> {selectedField.name}
            </div>
            <Pill tone="emerald">{selectedField.crop_type || 'No crop'}</Pill>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <div>
              <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">Area</div>
              <div className="font-semibold text-sm">{selectedField.area_hectares ? selectedField.area_hectares.toFixed(2) + ' ha' : '—'}</div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">Crop</div>
              <div className="font-semibold text-sm">{selectedField.crop_type || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">Variety</div>
              <div className="font-semibold text-sm">{selectedField.crop_variety || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">Soil Type</div>
              <div className="font-semibold text-sm">{selectedField.soil_type || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">Irrigation</div>
              <div className="font-semibold text-sm">{selectedField.irrigation_method || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">Water Source</div>
              <div className="font-semibold text-sm">{selectedField.water_source || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">Planting Date</div>
              <div className="font-semibold text-sm">{selectedField.planting_date || '—'}</div>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">Expected Harvest</div>
              <div className="font-semibold text-sm">{selectedField.expected_harvest_date || '—'}</div>
            </div>
          </div>

          {/* NDVI raster display */}
          {ndviData && (
            <div className="mt-4 p-4 rounded-lg bg-[var(--surface)] border border-[var(--border)]">
              <div className="flex items-center gap-2 text-sm font-medium mb-3">
                <Satellite size={16} className="text-[var(--cyan)]" />
                {t('agriculture.ndviRaster', 'NDVI Raster')}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
                <div>
                  <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">Mean NDVI</div>
                  <div className="font-semibold text-sm">{ndviData.stats?.mean?.toFixed(4) ?? '—'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">Median</div>
                  <div className="font-semibold text-sm">{ndviData.stats?.median?.toFixed(4) ?? '—'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">Min / Max</div>
                  <div className="font-semibold text-sm">{ndviData.stats?.min?.toFixed(3) ?? '—'} / {ndviData.stats?.max?.toFixed(3) ?? '—'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">Valid Pixels</div>
                  <div className="font-semibold text-sm">{ndviData.stats?.valid_pixels?.toLocaleString() ?? '—'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">NoData Pixels</div>
                  <div className="font-semibold text-sm">{ndviData.stats?.nodata_pixels?.toLocaleString() ?? '—'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">Negative NDVI</div>
                  <div className="font-semibold text-sm">{ndviData.stats?.negative_pixels?.toLocaleString() ?? '—'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">Resolution</div>
                  <div className="font-semibold text-sm">{ndviData.width} × {ndviData.height}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">CRS</div>
                  <div className="font-semibold text-sm">{ndviData.crs}</div>
                </div>
              </div>
              {ndviData.png_base64 && (
                <div className="mt-3">
                  <img
                    src={`data:image/png;base64,${ndviData.png_base64}`}
                    alt="NDVI Raster"
                    className="w-full rounded-lg border border-[var(--border)]"
                    style={{ maxHeight: '400px', objectFit: 'contain' }}
                  />
                  <div className="mt-2 text-[10px] text-[var(--text-disabled)]">
                    Bounds: {ndviData.bounds?.[0]?.[0]?.toFixed(4)}, {ndviData.bounds?.[0]?.[1]?.toFixed(4)} to {ndviData.bounds?.[1]?.[0]?.toFixed(4)}, {ndviData.bounds?.[1]?.[1]?.toFixed(4)} · NoData: {ndviData.nodata}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Product selector + Load NDVI */}
          {products.length > 0 && (
            <div className="mt-3 flex items-center gap-2">
              <select
                value={selectedProductId || ''}
                onChange={e => setSelectedProductId(e.target.value)}
                className="px-2 py-1.5 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-xs flex-1"
              >
                <option value="">Select product...</option>
                {products.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.id} ({p.observedAt ? new Date(p.observedAt).toLocaleDateString() : '—'})
                  </option>
                ))}
              </select>
              <Btn variant="primary" onClick={() => selectedProductId && loadNDVI(selectedProductId)} disabled={ndviLoading || !selectedProductId}>
                {ndviLoading ? 'Loading...' : t('agriculture.loadNDVI', 'Load NDVI')}
              </Btn>
              {ndviError && <span className="text-red-400 text-xs ml-2">{ndviError}</span>}
            </div>
          )}
          {products.length === 0 && (
            <div className="mt-3 text-xs text-[var(--text-tertiary)]">
              {t('agriculture.noProducts', 'No satellite products yet. Use the satellite search above to find and process imagery.')}
            </div>
          )}

          {/* Satellite search */}
          <div className="mt-4 p-4 rounded-lg bg-[var(--surface)] border border-[var(--border)]">
            <div className="flex items-center gap-2 text-sm font-medium mb-3">
              <Satellite size={16} className="text-[var(--cyan)]" />
              {t('agriculture.satellite', 'Satellite Data')}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-2 mb-3">
              <input
                type="date"
                value={satDateRange.start}
                onChange={e => setSatDateRange({ ...satDateRange, start: e.target.value })}
                className="px-2 py-1.5 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-xs"
              />
              <input
                type="date"
                value={satDateRange.end}
                onChange={e => setSatDateRange({ ...satDateRange, end: e.target.value })}
                className="px-2 py-1.5 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-xs"
              />
              <input
                type="number"
                value={satDateRange.maxCloud}
                onChange={e => setSatDateRange({ ...satDateRange, maxCloud: e.target.value })}
                placeholder="Max cloud %"
                className="px-2 py-1.5 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-xs"
              />
              <Btn variant="primary" onClick={searchSatellite} disabled={satelliteLoading}>
                {satelliteLoading ? '...' : t('agriculture.searchSatellite', 'Search')}
              </Btn>
            </div>

            {satelliteResults.length > 0 && (
              <div className="space-y-2 max-h-[300px] overflow-y-auto">
                <div className="text-xs text-[var(--text-tertiary)] mb-1">
                  {satelliteResults.length} acquisitions found
                </div>
                {satelliteResults.map((acq: any, i: number) => (
                  <div key={i} className="flex items-center justify-between p-2 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)]">
                    <div>
                      <div className="text-xs font-medium">{acq.productId?.substring(0, 40)}...</div>
                      <div className="text-[10px] text-[var(--text-tertiary)]">
                        {new Date(acq.acquisitionDate).toLocaleDateString()} · {acq.cloudCover?.toFixed(1)}% cloud
                      </div>
                    </div>
                    <Pill tone={acq.cloudCover < 10 ? 'emerald' : acq.cloudCover < 30 ? 'amber' : 'rose'}>
                      {acq.cloudCover < 10 ? 'clear' : acq.cloudCover < 30 ? 'partial' : 'cloudy'}
                    </Pill>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
