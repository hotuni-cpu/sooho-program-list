"""Offline guard checks. No credentials, network or model requests."""
import runpy
from pathlib import Path

api = runpy.run_path(str(Path(__file__).resolve().parents[1]/'pc-helper'/'astra-review.py'))
account = dict(type='chatgpt', planType='prolite')
models = [dict(model=api['MODEL'], inputModalities=['image','text'])]
usage = dict(ordinaryUsageAllowed=True, rateLimits=dict(credits=dict(hasCredits=False, unlimited=False)))
api['guard'](account, usage, models)
for a,u,m in [
    ({'type':'apiKey'},usage,models),
    (account,{},models),
    (account,{**usage,'ordinaryUsageAllowed':False},models),
    (account,{**usage,'rateLimits':{'credits':{'hasCredits':True,'unlimited':False}}},models),
    (account,{**usage,'rateLimits':{}},models),
    (account,usage,[]),
    (account,usage,[dict(model=api['MODEL'], inputModalities=['text'])])
]:
    try:
        api['guard'](a,u,m)
    except ValueError:
        continue
    raise AssertionError('guard failed open')
print('PASS subscription only, no API, no credits, no model fallback')
