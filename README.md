# 🛠 GitHub Multitool

**90+ commands in one CLI for GitHub developers.** Repositories, issues, pull requests, Actions, releases, branches, tags, labels, orgs, pages, file generators, HTML reports and much more — zero external dependencies, just Node.js.

[![License](https://img.shields.io/github/license/mKib-v/github-multitool)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D18-green)](package.json)
![No dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)

---

## ✨ Features

| Category | Commands |
|---|---|
| 🔐 Auth | `auth set`, `auth remove`, `auth status` |
| 👤 Profile & stats | `profile`, `stats`, `events`, `report user` |
| 📦 Repositories | `repo create/delete/view/list/search/fork/topics/rename/clone/contributors/tree/archive/unarchive` |
| 🐛 Issues | `issue create/list/close/open/view/comment/assign/search/label/unlabel` |
| 🔀 Pull requests | `pr list/create/merge/close/review/diff/check/files/checkout/reviewers` |
| 📝 Gists | `gist create/list/delete` |
| ⚙️ Actions | `actions list/rerun/cancel/logs/dispatch/workflows/artifacts/download/secrets` |
| 🏷 Releases | `release create/list/view/upload/delete` |
| 🌿 Branches & tags | `branch list/create`, `tag list/create` |
| 🏷 Labels | `label create`, `issue label/unlabel` |
| 🏢 Organizations | `org repos/members/teams` |
| 🌐 Pages | `pages enable/status` |
| ⭐ Social | `star`, `unstar`, `watch`, `unwatch`, `follow`, `unfollow` |
| 📄 Generators | `init`, `gitignore`, `readme`, `license`, `issue-templates`, `security`, `contributing`, `workflow` |
| 📊 Reports | `report repo`, `report user`, `report top` (HTML) |
| 🔍 Search & trends | `trending`, `code search`, `user search`, `contributors find` |
| 🧹 Cleanup | `cleanup-branches`, `branches-delete`, `todo` |
| 🔔 Notifications | `notifications` |
| ⚙️ Config | `config set repo`, `config show` |
| ⚡ Utilities | `rate-limit`, `rate-reset`, `weekly`, `badge` |

## 🚀 Installation

```bash
# 1. Clone
git clone https://github.com/mKib-v/github-multitool.git
cd github-multitool

# 2. Make the command available (optional)
npm link        # or: npm install -g .
```

## 🔑 Authentication

Get a token: **GitHub → Settings → Developer settings → Personal access tokens → Generate new token** (scopes: `repo`, `workflow`, `gist`).

```bash
ght auth set ghp_your_token     # saves token to .ght-token (already in .gitignore)
ght auth status                 # check
```

> ⚠️ Never commit your token! The `.ght-token` file is already in `.gitignore`.

## 📖 Usage examples

```bash
# Create a repository
ght repo create my-app --desc "My app" --private

# Search interesting stuff
ght repos search "machine learning" --lang python --stars ">500"

# Create an issue
ght issue create owner/repo "Found a bug" --body "Steps to reproduce..." --label bug

# Squash-merge a PR
ght pr merge owner/repo 12 --method squash

# Create a release
ght release create owner/repo v1.0.0 --name "First release" --notes "Many fixes"

# Generate README and license
ght readme --name my-app --desc "Cool project" --badges
ght license --type mit --holder "Your Name"

# HTML report for a repo
ght report repo owner/repo     # → report-repo.html

# Weekly GitHub trends
ght trending --period weekly

# Run a workflow manually
gh actions dispatch owner/repo ci.yml --ref main --inputs '{"version":"1.0"}'

ght pr checkout owner/repo 42        # switch to PR branch locally
ght release upload owner/repo v1.0.0 dist/app.zip

ght config set repo owner/repo      # set a default repo to omit OWNER/REPO


# Delete merged branches
ght cleanup-branches owner/repo
ght branches-delete owner/repo old-branch-1 old-branch-2
```

## ✅ Tests

Zero-dependency tests using the built-in `node:test` runner:

```bash
npm test            # or: node --test
```

The CI workflow (`.github/workflows/ci.yml`) runs the test suite on Node 18, 20 and 22 for every push and PR.

## 🤝 Contributing

1. Fork the repository
2. Create a branch: `git checkout -b feature/awesome`
3. Make changes and add a command to `COMMANDS` (src/cli.js)
4. Open a Pull Request

## 💖 Support

If you find this tool useful, consider sponsoring: https://github.com/sponsors/mKib-v

## 📄 License

MIT — free to use, modify and distribute.
