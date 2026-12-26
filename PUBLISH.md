# 发布指南

本仓库是 DSH bundle 插件。发布到两条通道：

| 通道 | 内容 | 适合谁 |
|---|---|---|
| **GitHub 仓库** | 全部 2,764 个文件，**含 55.7 MB 随包语料** | 想开箱即用的用户 |
| **npm 包** | 121 个文件 / 587 KB，**不含语料** | CI 环境、已有语料的团队 |

两条通道装出来的技能完全一样，只是 npm 版需要自己导入一次语料
（`cnlaw seed` 在缺 seed 时会打印三条替代路径）。

---

## 一次性准备

### 1. 替换占位符（已完成）

仓库里的 `OWNER` 已替换为 `lijiajun1997`。若要换成别的账号：

```bash
grep -rn "OWNER" --include="*.json" --include="*.md" --include="*.py" --include="*.mjs" .
sed -i "s/lijiajun1997/<你的用户名>/g" package.json README.md README.zh.md docs/DETAIL.md
```

### 2. 建仓库

仓库需先在 GitHub 上创建（**空仓库**，不要勾 README / .gitignore）：

<https://github.com/new?name=cn-law-skills>

然后：

```bash
git remote add origin https://github.com/lijiajun1997/cn-law-skills.git
git push -u origin main
```

推送时 Git Credential Manager 会弹浏览器登录（一次），之后缓存。

### 3. 打标签

```bash
git tag -a v1.0.0 -m "v1.0.0"
git push origin v1.0.0
```

打标签会触发 `.github/workflows/release.yml`：建 GitHub Release。
npm 那一步**只在仓库配了 `NPM_TOKEN` secret 时才跑**，没配就跳过，不阻塞发版。

---

## 已踩过的坑

**`secrets` 不能出现在 job 级的 `if` 里。**

写成这样：

```yaml
jobs:
  npm:
    if: ${{ secrets.NPM_TOKEN != '' }}     # ← 错
```

GitHub 会**编译整个工作流失败**：运行的名字退化成文件路径
（`name: .github/workflows/release.yml` 而不是 `Release`），
**一个 job 都不生成**，而且每次 push 都会失败一次。

诊断方法：

```bash
curl -s https://api.github.com/repos/<owner>/<repo>/actions/workflows \
  -H "Authorization: Bearer $TOKEN" | jq '.workflows[].name'
```

如果 `name` 等于 `path`，就是工作流没被解析出来。

正确做法：把判断放到 **step 里**，用 `env` 取值：

```yaml
      - name: 发布到 npm
        run: |
          if [ -z "$NODE_AUTH_TOKEN" ]; then
            echo "::notice::未配置 NPM_TOKEN，跳过"
            exit 0
          fi
          npm publish --access public
        env:
          NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}
```

`secrets` 在 step 级 `env` 里是可用的。

---

## npm 发布

### 首次需要配置 token

在 <https://www.npmjs.com/settings/access-tokens> 建一个 **Automation** token，
勾选 `read:packages` 与 `write:packages`。

GitHub Actions 用仓库的 Secret：

```
Settings → Secrets and variables → Actions → New repository secret
  Name: NPM_TOKEN
  Value: <你的 token>
```

本地发版则：

```bash
npm login --auth-type=legacy --registry https://registry.npmjs.org
```

### 本地发版

```bash
npm publish --access public
```

包名 `cn-law-skills` 已在 npm 上被占用的可能性不大，但发之前建议先查：

```bash
npm view cn-law-skills 2>&1 | head -3
```

### 发版后

```bash
npm view cn-law-skills          # 确认已上架
npm install -g cn-law-skills    # 试装
```

---

## 插件市场条目

市场索引在 `lijiajun1997/dsh-plugin-market` 仓库，格式见该仓库的构建脚本。
生成一条：

```bash
python tools/build-market-entry.py --owner <你的用户名> --output /tmp/entry.json
```

生成的条目形如：

```json
{
  "name": "cn-law-skills",
  "title": "中国法技能包",
  "description": { "en": "…", "zh": "…" },
  "icon": "https://cdn.jsdelivr.net/npm/cn-law-skills@1.0.0/icon.svg",
  "author": "<你的用户名>",
  "homepage": "https://github.com/<你的用户名>/cn-law-skills",
  "repository": { "url": "https://github.com/<你的用户名>/cn-law-skills" },
  "metadata": {
    "category": "tools",
    "keywords": ["dsh-plugin", "skills", "legal", "china-law", "…"],
    "labels": ["fs-read", "shell"],
    "sortKeys": { "downloads": 0, "stars": 0, "added": 1790000000 }
  },
  "versions": [{
    "version": "1.0.0",
    "publishTimestamp": 1790000000,
    "source": { "type": "npm" },
    "engines": { "dsh": ">=0.3.0-rc.3" }
  }]
}
```

市场索引**不是**在本仓库发布 —— 需要给 `lijiajun1997/dsh-plugin-market` 提 PR，
或按该仓库的收录流程走。

---

## 用户怎么装

### 从 GitHub

```bash
git clone https://github.com/<你的用户名>/cn-law-skills
dsh plugin install ./cn-law-skills
```

或 **Plugins → Add plugin → 选目录**。

### 从 npm

```bash
dsh plugin install cn-law-skills
```

装完需要导入语料：

```bash
# 从公开镜像（推荐）
git clone --depth 1 https://github.com/THUboran/china-law-mcp.git /tmp/thu
python .../cn-law-corpus/scripts/cnlaw.py import \
    --source thuboran-china-law-mcp --from /tmp/thu/data/laws.db
```

---

## 发版前自检

```bash
python tools/audit.py .                    # 质量自检
python tools/tests/test_skill_links.py     # 技能协作性
python tools/tests/test_content_parity.py  # 知识层结构
python tools/build-registry.py --check     # registry 与 SKILL.md 同步
node tools/verify-bundle.mjs               # bundle 自检
```

CI（`.github/workflows/ci.yml`）跑的就是这六项。

---

## 版本号与 `engines.dsh`

- `package.json` 的 `version` 与 git tag 保持一致（`v1.0.0` ↔ `1.0.0`）。
- `engines.dsh` 声明支持的 DSH 版本。当前写作 `^0.3.0-rc.3`。
  换 DSH 大版本时记得同步改 —— 声明不符会让安装被拒
  （错误码 `incompatible-version`）。
- 读运行中的版本：

```bash
dsh --profile <profile> --dump-config | head -20
```
