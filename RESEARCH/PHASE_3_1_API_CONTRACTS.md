# API Contracts

GET /v1/datasets -> {datasets:[{dataset_id,rows,columns,target,timestamp,fingerprint,...}]}. POST /v1/benchmark/forecast {dataset_id,split_ratio} -> {dataset_fingerprint,split,methods:{persistence,climatology:{mae,rmse,bias,r2,n}},quality,version}.
