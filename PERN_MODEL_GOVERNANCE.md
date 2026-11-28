# PERN Model Governance

## Status: IMPLEMENTED (Core)

### Model Registry
- Table: `model_registry`
- Fields: id, org_id, model_type, target_variable, version, artifact_path, training_dataset_hash, metrics, status, champion, approved_by, approved_at

### Model Lifecycle
- candidate → champion → retired
- Only one champion per target variable per organization

### Champion/Challenger Promotion
Implemented in `research-engine.js`:
- `registerModel(orgId, model)` — Register new candidate
- `promoteModel(orgId, modelId, approvedBy)` — Promote to champion (demotes current)
- `listModels(orgId, filters)` — List models with filters

### Promotion Criteria
A challenger can replace a champion only when:
1. Training data is eligible
2. Evaluation is reproducible
3. Independent testing is successful
4. Performance is better on relevant metrics
5. Statistical uncertainty supports the conclusion
6. No unacceptable subgroup degradation
7. Safety requirements are met
8. Authorized person approves promotion

### Model Monitoring
- Track degradation after deployment
- Trigger reevaluation when performance changes
- No automatic retraining on unverified observations

### Tenant Isolation
- Models are organization-scoped
- Cross-organization model sharing requires explicit authorization
- Training data from one org cannot leak into another org's model
EOF
Write-Host "Created PERN_MODEL_GOVERNANCE.md"