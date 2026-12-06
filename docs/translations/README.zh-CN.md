<div align="center">

# Bitwarden Duplicate Merger

**查找并合并 Bitwarden 密码库中的重复登录项，任何修改前都有审核界面。**

### [▶ 试用在线演示](https://thomlaurent.github.io/bitwarden-duplicate-merger/) · [下载](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest)

<sub>虚构的密码库，在浏览器中运行，无需安装。</sub>

[![tests](https://github.com/ThomLaurent/bitwarden-duplicate-merger/actions/workflows/tests.yml/badge.svg)](https://github.com/ThomLaurent/bitwarden-duplicate-merger/actions/workflows/tests.yml)
[![release](https://img.shields.io/github/v/release/ThomLaurent/bitwarden-duplicate-merger?label=download)](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest)
[![demo](https://img.shields.io/badge/demo-try%20in%20your%20browser-orange)](https://thomlaurent.github.io/bitwarden-duplicate-merger/)
![python](https://img.shields.io/badge/python-3.10%2B-blue)
![dependencies](https://img.shields.io/badge/dependencies-none-brightgreen)
[![license](https://img.shields.io/badge/license-Unlicense-blue)](../../LICENSE)

[English](../../README.md) · [Français](README.fr.md) · [Español](README.es.md) · [Deutsch](README.de.md) · 简体中文

<a href="https://thomlaurent.github.io/bitwarden-duplicate-merger/"><img src="../screenshots/review-conflict.png" alt="审核界面：三个 Steam 登录项，包含两个不同的密码" width="900"></a>

</div>

从浏览器或其他密码管理器导入后，密码库里常常有同一个账号的多个副本：`www.amazon.com`、`login.amazon.com` 和 `amazon.com/ap/signin`，用户名和密码都相同。Bitwarden 本身无法合并它们，手动处理几百个登录项需要好几个小时。

本工具会把这些重复项分组，为每组给出合并建议，让你在本地网页中检查并修改每个决定，然后通过 Bitwarden 官方 CLI 只应用你确认过的内容。

## 工作流程

1. **启动工具。** 工具会在自己的窗口或浏览器中打开：可以先用演示数据试用，或登录你的密码库。
2. **审核建议。** 域名和用户名相同的登录项会被分组。规则无法自行决定的组（密码不同、包含通行密钥等）会被标出。
3. **随意修改**：合并哪些登录项（把一个拖到另一个上，需要时同一网站可以有多个合并）、名称、密码、TOTP、文件夹、备注、自定义字段、附件、URI、要移到回收站的登录项。需要时可以手动分组（例如 `ebay.com` 和 `ebay.co.uk`）。
4. **随时中断和继续。** 决定会保存到文件中，重启电脑后也能继续。
5. **应用** 全部或部分已确认的组。报告会列出执行结果，并优先显示你与规则不同的决定。

## 保证

- **你的主密码只留在内存中。** 你可以在页面中输入，页面通过环境变量把它交给 Bitwarden 官方 CLI，绝不写入磁盘或命令行。也可以让它完全不经过工具：在只有 CLI 读取的终端窗口中输入，与你自己使用 `bw` 一样安全。无论哪种方式，工具都只在内存中保存 `bw` 返回的会话密钥。
- **秘密信息不会写入磁盘或日志。** 密码、TOTP 密钥、字段值和备注只在内存中比较。只有点击 "show" 时页面才显示。
- **未经你确认不会做任何修改**，并且只应用已确认的组。
- **不会执行过期的计划。** 应用每个组之前，工具会向 Bitwarden 确认其中的项在你审核后没有变化。若有变化，则跳过该组并在报告中说明。
- **可撤销。** 重复项进入 Bitwarden 回收站（保留 30 天），保留的项保持原有 ID、附件和通行密钥，应用前还会生成加密备份。
- **仅限本地。** 在工具自己的窗口中，页面直接与工具通信，不开放任何端口。在浏览器中，页面只在 `127.0.0.1` 上提供，并使用随机令牌保护。除 `bw` 连接你的 Bitwarden 服务器、下文所述的 `bw` 下载，以及启动时检查本工具是否有新版本（只显示链接，不会下载任何内容）外，没有任何网络访问。
- **官方 Bitwarden CLI。** 如果没有安装 `bw`，本工具会提议从 Bitwarden 在 GitHub 上的发布版本下载，并校验其 SHA-256。之后每月检查一次，保持这份副本为最新版本。
- **小巧易读。** 约 3500 行 Python 和 JavaScript，只用标准库。Windows 和 macOS 可执行文件额外包含一个固定版本的库 pywebview，用于显示窗口。

## 快速开始

**先试用**一个虚构的密码库，无需 Bitwarden CLI 或账号：[在线演示](https://thomlaurent.github.io/bitwarden-duplicate-merger/)，无需安装，直接在浏览器中运行。或者在第一个页面选择 **Try it on demo data**，或者加上 `--demo` 启动（例如 `python bw_dedupe.py --demo`）。不会向任何密码库写入内容。

<details open>
<summary><b>Windows</b></summary>

1. 从 [最新版本](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest) 下载 **`bw-dedupe-windows-x64.exe`**。
2. 把它放进单独的文件夹，例如在“文档”中新建一个 `bw-dedupe` 文件夹。你的决定和报告会保存在它旁边。
3. 双击运行。如果 Windows 显示“Windows 已保护你的电脑”，点击 **更多信息**，再点击 **仍要运行**：该文件没有签名。
4. 工具会在自己的窗口中打开。选择 **Try it on demo data** 用虚构的密码库看看，或选择 **Use my Bitwarden vault**。
5. 第一次运行时，页面会提议下载 Bitwarden 官方命令行工具。然后选择服务器（bitwarden.com、bitwarden.eu 或你自己的）并用电子邮件、主密码和两步登录验证码登录，可以在页面中完成，也可以按你的喜好在终端窗口中完成。

关闭窗口或点击右上角的电源按钮即可退出。如果没有 Microsoft Edge WebView2 运行时（Windows 10 和 11 自带，除非被移除），工具会改为在浏览器中打开，并在关闭页面几分钟后自动停止。

</details>

<details>
<summary><b>macOS</b></summary>

1. 从 [最新版本](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest) 下载 **`bw-dedupe-macos-arm64.zip`**。它适用于搭载 Apple 芯片（M1 或更新）的 Mac；Intel Mac 请从源码运行。
2. 如果 Safari 没有自动解压，请打开 zip 文件，然后把 **Bitwarden duplicate merger** 放进单独的文件夹，例如在“文稿”中新建一个 `bw-dedupe` 文件夹。你的决定和报告会保存在它旁边。
3. 双击运行。第一次运行时，macOS 会因为文件没有签名而拒绝：点击 **完成**，打开 **系统设置**，进入 **隐私与安全性**，向下滚动并点击 **仍要打开**，然后确认。
4. 工具会在自己的窗口中打开：选择演示或你的密码库，第一次运行时下载 Bitwarden 命令行工具，然后登录。

</details>

<details>
<summary><b>Linux</b></summary>

从 [最新版本](https://github.com/ThomLaurent/bitwarden-duplicate-merger/releases/latest) 下载 **`bw-dedupe-linux-x64`**，然后在终端中运行：

```bash
chmod +x bw-dedupe-linux-x64
```
```bash
./bw-dedupe-linux-x64
```

然后按浏览器中打开的页面操作。

</details>

<details>
<summary><b>从源码运行</b>（任何装有 Python 3.10+ 的系统）</summary>

无需安装任何东西：

```bash
git clone https://github.com/ThomLaurent/bitwarden-duplicate-merger
```
```bash
cd bitwarden-duplicate-merger
```
```bash
python bw_dedupe.py
```

</details>

可执行文件自带 Python，因此无论你安装的 Python 版本如何，只要 `bw` 的命令不变，就能继续使用。每个文件都由 GitHub Actions 从本仓库构建，可以这样验证：

```bash
gh attestation verify bw-dedupe-windows-x64.exe --repo ThomLaurent/bitwarden-duplicate-merger
```

更多内容（英文）：[使用指南](../USAGE.md)。

## 项目状态

本工具**按原样**分享，之后大概率不会再改进。我写它是为了清理自己的密码库，觉得公开分享比自己留着更好。希望它能帮你省下重新开发所需的时间和 token，更重要的是，省下手动合并几百个登录项的时间。

仅在 Windows 上手动测试过。macOS 和 Linux 的可执行文件会构建并通过自动化测试，但还没有人手动试过。

打开的 Issue 是我自己的待办清单。其他人提交的 Issue 和 Pull Request 可能得不到回复。欢迎 fork：代码属于公有领域（[Unlicense](../../LICENSE)），[AGENTS.md](../../AGENTS.md) 为你和 AI 编程助手说明了代码结构。

本项目与 Bitwarden, Inc. 无关。"Bitwarden" 是 Bitwarden, Inc. 的商标。
