"""Replay a fixed, synthetic agent trace. No network, LLM, or third-party packages."""
import json
from collections import Counter

# The new error is available only after the second model call.
STEPS = ["读取请求", "导出初稿", "定位错误", "检查成品"]
QUERIES = ["周报 导出", "周报 导出", "PDF F07", "PDF F07"]
MEMORIES = [
    ("M1", "alpha", "周报 导出 双栏 模板"),
    ("M2", "alpha", "PDF F07 嵌入 字体"),
    ("M3", "alpha", "周报 邮件 收件人"),
    ("M4", "beta", "PDF F07 外部 模板"),
]
# Only the scorer sees required evidence and deadlines.
DEADLINES = {"M1": 1, "M2": 2}
POLICIES = {
    "不检索": [],
    "轮首一次": [0],
    "每步重查": [0, 1, 2, 3],
    "遇错补查": [0, 2],
}


def search(query):
    terms = set(query.split())
    ranked = []
    for key, project, content in MEMORIES:
        if project != "alpha":
            continue
        hits = len(terms.intersection(content.split()))
        if hits:
            ranked.append((hits, key))
    ranked.sort(key=lambda pair: (-pair[0], pair[1]))
    return [key for _, key in ranked[:2]]


def replay(triggers, budget):
    visible = []
    counts = Counter()
    trace = []
    for step, title in enumerate(STEPS):
        query = QUERIES[step] if step in triggers else ""
        candidates = search(query) if query else []
        counts.update(candidates)
        added = [key for key in candidates if key not in visible][:budget]
        visible.extend(added)
        trace.append(dict(step=title, query=query, candidates=candidates,
                          added=added, visible=visible.copy()))
    timely = [key for key, deadline in DEADLINES.items()
              if key in trace[deadline]["visible"]]
    return dict(calls=len(triggers), timely=timely, injected=visible,
                repeats=sum(counts.values()) - len(counts), trace=trace)


if __name__ == "__main__":
    results = {budget: {name: replay(steps, budget) for name, steps in POLICIES.items()}
               for budget in (1, 2)}
    print(json.dumps(results, ensure_ascii=False, indent=2))
