import pandas as pd
df = pd.read_csv('data/real_labeled.csv')
df = df.sort_values('ts').reset_index(drop=True)
df['site_id'] = df.groupby(['latitude','longitude']).ngroup()
print('First 20 rows site_id and ts:')
for i in range(20):
    print('  row %d: site=%s, ts=%s' % (i, df['site_id'].iloc[i], df['ts'].iloc[i]))
print()
same = 0
diff = 0
for i in range(len(df)-1):
    if df['site_id'].iloc[i] == df['site_id'].iloc[i+1]:
        same += 1
    else:
        diff += 1
print('Consecutive rows: same_site=%d, diff_site=%d' % (same, diff))
