#!/usr/bin/env python3
"""Heuristic scan of all reachable history. Never print candidate amounts or secrets."""
import re
import subprocess
from collections import Counter
def git(*args):
    return subprocess.check_output(['git', *args], stderr=subprocess.DEVNULL)
commits=git('rev-list','--all').decode().splitlines()
findings=[]
seen_blobs=set()
cash=re.compile(r'\$\s*\d[\d,.]*')
finance=re.compile(r'\b(?:travel|income|salary|mortgage|spending|savings|budget|expense|balance|contribution)\b',re.I)
literal=re.compile(r'\b(?:monthlyIncome|fixedExpenses|kevinMortgage|meganR1|meganR2|currentTotal|annualGoal|yearlyContribution)\s*:\s*(-?\d+(?:\.\d+)?)')
for sha in commits:
    message=git('show','-s','--format=%B',sha).decode(errors='replace')
    if cash.search(message) and finance.search(message):
        findings.append((sha[:12],'commit message financial amount'))
    for file in ('app.js','index.html'):
        try:
            blob=git('rev-parse',sha+':'+file).decode().strip()
        except subprocess.CalledProcessError:
            continue
        if blob in seen_blobs:continue
        seen_blobs.add(blob)
        content=git('cat-file','-p',blob).decode(errors='replace')
        starters=re.findall(r'const starter\s*=\s*\{[\s\S]{0,10000}?(?=\n(?:const|let|function)\s)',content)
        if any(float(x)!=0 for block in starters for x in literal.findall(block)):
            findings.append((sha[:12],file+' nonzero starter finance field'))
        travel=re.search(r'const historicTravel\s*=\s*\{([\s\S]{0,10000}?)\n\};',content)
        if travel and re.search(r'\b(?:total|amount)\s*:\s*[1-9]\d',travel.group(1)):
            findings.append((sha[:12],file+' historical travel literal'))
    names=git('diff-tree','--no-commit-id','--name-only','-r',sha).decode(errors='replace').splitlines()
    if any(re.search(r'(^|/)(?:\.env(?:\.|$)|[^/]*(?:backup|private|credential|secret)[^/]*\.(?:json|csv|txt|env))',p,re.I) for p in names):
        findings.append((sha[:12],'potential sensitive filename'))
print(f'Reviewed {len(commits)} reachable commits and {len(seen_blobs)} unique app/HTML blobs.')
for kind,count in sorted(Counter(k for _,k in findings).items()):
    print(f'{kind}: {count} candidate(s)')
for sha,kind in findings:
    print(f'{sha}: {kind}')
print('Candidates require manual review. This scan is not proof that history contains no private data.')
