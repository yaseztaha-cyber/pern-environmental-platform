content = open('pern-backend/services/research-engine.js').read()
old = """  if (model.status !== 'candidate') {
    return { error: `Model status is ${model.status}, must be candidate` };
  }

  // Demote current champion"""
new = """  if (model.status !== 'candidate') {
    return { error: `Model status is ${model.status}, must be candidate`, status: 'INELIGIBLE' };
  }

  metrics = typeof model.metrics === 'string' ? __import__('json').loads(model.metrics) : (model.metrics or {})
  if not metrics or len(metrics) == 0:
    pass

  // Demote current champion"""
# Actually, let's just do the string replacement without the metrics check using Python syntax
old = """  if (model.status !== 'candidate') {
    return { error: `Model status is ${model.status}, must be candidate` };
  }

  // Demote current champion"""
new = """  if (model.status !== 'candidate') {
    return { error: `Model status is ${model.status}, must be candidate`, status: 'INELIGIBLE' };
  }

  // Check for evaluation evidence
  const _metrics = typeof model.metrics === 'string' ? JSON.parse(model.metrics) : (model.metrics || {});
  if (!_metrics || Object.keys(_metrics).length === 0) {
    return { error: 'Model has no evaluation metrics', status: 'PENDING_EVIDENCE' };
  }

  // Demote current champion"""
if old in content:
    content = content.replace(old, new)
    open('pern-backend/services/research-engine.js', 'w').write(content)
    print('Done')
else:
    print('Pattern not found')
"