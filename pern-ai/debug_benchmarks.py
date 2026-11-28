import sys
sys.path.insert(0, 'pern-ai')
from app.generalization_benchmark import run_generalization
from app.multihorizon_benchmark import run_multihorizon
import json

print('=== Phase 3.2 Generalization Benchmark ===')
g = run_generalization()
print('Baselines:', json.dumps(g['baselines'], indent=2))
print('Dataset:', g['dataset_id'], 'fingerprint:', g['dataset_fingerprint'][:16])
print('Train rows:', g['primary_split']['train_rows'], 'Test rows:', g['primary_split']['test_rows'])

print()
print('=== Phase 3.3 Multi-Horizon Benchmark ===')
m = run_multihorizon()
print('Dataset:', m['dataset_id'], 'fingerprint:', m['dataset_fingerprint'][:16])
print('Train rows:', m['train_rows'])
for h, r in m['horizons'].items():
    if 'error' not in r:
        print('%s: persistence MAE=%s climatology MAE=%s n=%s' % (h, r['persistence']['mae'], r['climatology']['mae'], r['n']))
    else:
        print('%s: %s' % (h, r['error']))
