# 文档索引

## 在使用中的文档

与当前实现保持一致，改代码时同步更新。

| 文件 | 内容 |
| --- | --- |
| [`free-tier-plan.md`](free-tier-plan.md) | Spark 免费套餐的能力边界、`FEATURES` 开关设计、本地 Steam 同步替代方案、回 Blaze 的步骤 |
| [`firebase-security.md`](firebase-security.md) | 安全模型：Firestore 规则边界、App Check（reCAPTCHA Enterprise）与云函数防刷配置、本地同步脚本特权、CSV/AI 客户端防护与仓库密钥卫生 |
| [`ai-recommendation-contract.md`](ai-recommendation-contract.md) | AI 推荐的提示词、Firebase AI Logic（`gemini-4-hydrogen`）参数与 JSON 输出契约 |

## 存档

[`archive/`](archive/) 保存一次性审计与已完成的改造方案，**内容不再维护**，仅作决策追溯。
文中出现的 `docs/xxx.md` 路径是移动前的写法，实际位置已改为 `docs/archive/xxx.md`。
