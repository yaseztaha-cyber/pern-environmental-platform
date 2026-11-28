import re

with open('pern-backend/services/research-engine.js', 'r') as f:
    content = f.read()

start = content.find('async function runBenchmark(')
end = content.find('async function registerArtifact', start)
old_func = content[start:end]

# Read new function from a separate file
with open('new_benchmark_func.txt', 'r') as f:
    new_func = f.read()

content = content.replace(old_func, new_func)
with open('pern-backend/services/research-engine.js', 'w') as f:
    f.write(content)
print("Done")
