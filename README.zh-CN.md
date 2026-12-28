<p align="center">
  <a href="iOS/Resources/Assets.xcassets/AppIcon.appiconset/icon.png"><img src="docs/logo.png" width="96" height="96" alt="News on Air 老鹰图标"></a>
</p>
<h1 align="center">News on Air（NoA）</h1>
<p align="center">浏览全球十大热点，按类别筛选 24 小时快讯，阅读个性化推荐。查看报道来源，或用 Google Gemma 根据照片生成可编辑的新闻初稿。</p>
<p align="center"><strong><a href="https://github.com/hulutu1987/News-on-Air/releases/download/v1.3.2/News-on-Air-1.3.2.apk">下载 News on Air 1.3.2 安卓安装包 · APK</a></strong> &nbsp; Android 10+ · 71.1 MiB · <a href="https://github.com/hulutu1987/News-on-Air/releases/download/v1.3.2/News-on-Air-1.3.2.apk.sha256">SHA-256</a><br>安装后联网即可阅读，无需配置服务器。<br><a href="iOS/README.md">iPhone 和 iPad · 使用 Xcode 编译和签名</a></p>
<p align="center"><a href="README.md">English</a> · <a href="https://github.com/hulutu1987/News-on-Air/releases/tag/v1.3.2">1.3.2 发布说明</a> · <a href="docs/screenshots/README.md">图文使用指南</a> · <a href="https://github.com/hulutu1987/News-on-Air/archive/refs/heads/main.zip">下载源码</a> · <a href="Service/SELF_HOSTING.md">自部署</a> · <a href="docs/recommendations.md#中文说明">X 算法融入</a></p>

**从 GitHub 1.2.0、1.2.1、1.3.0 或 1.3.1 升级**　打开新版 APK，点「更新」即可保留原有数据。请勿卸载旧版。GitHub 安装包无法覆盖升级内部测试版。若系统提示签名冲突，请先查看[安卓安装指南](Android/README.md#install-news-on-air)。

## 1.3.2 · 阅读完整报道

全球榜和英文榜现在沿用采集器检查过正文的十大热点。原站无法访问时，若有经过核对的同一事件报道，阅读器会显示该报道并标明实际来源。点 **Show original** 可对照原文。

正文加载成功后，详情页会隐藏被截断的简介。若网络中断导致正文未能加载，恢复连接后会自动重试一次。部分媒体仍可能需要订阅。

<table>
  <tr>
    <td align="center" valign="top"><a href="docs/screenshots/top-ten.png"><img width="202" src="docs/screenshots/previews/top-ten.jpg" alt="Pixel 9a · 十大头条"></a><br><strong>Pixel 9a · 十大头条</strong></td>
    <td align="center" valign="top"><a href="docs/screenshots/reader-132.png"><img width="202" src="docs/screenshots/previews/reader-132.jpg" alt="Pixel 9a · 英文原文"></a><br><strong>Pixel 9a · 英文原文</strong></td>
    <td align="center" valign="top"><a href="docs/screenshots/iphone-reader-132.png"><img width="318" src="docs/screenshots/previews/iphone-reader-132.jpg" alt="iPhone · 译文与实际来源"></a><br><strong>iPhone · 译文与实际来源</strong></td>
  </tr>
</table>

[1.3.2 双端真机阅读截图](docs/screenshots/README.md#reading-132) · [1.3.1 榜单与来源](docs/screenshots/README.md#pixel-131)

首次翻译可能需要联网下载语言模型，准备期间可以先读原文。

[查看 Pixel 9a 真机截图与测试范围](docs/screenshots/README.md#pixel-131)

## AI 识图写稿

在 **Write** 添加照片，点 **AI report**，选好语言后点 **Send selected photo**。核对生成的图注、标题和正文，再决定只用图注，还是把整篇初稿带入编辑器。

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/ai-report-consent.png"><img src="docs/screenshots/previews/ai-report-consent.jpg" width="270" alt="Pixel 9a · 核对选中的图片并确认本次识图请求"></a><br>
      <strong>选择图片和写稿语言</strong>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/ai-report-review.png"><img src="docs/screenshots/previews/ai-report-review.jpg" width="270" alt="Pixel 9a · 编辑建议的图注、标题和正文"></a><br>
      <strong>核对并修改初稿</strong>
    </td>
  </tr>
</table>

[查看 Pixel 9a 操作图解](docs/screenshots/README.md#pixel-13) · 截图来自调用线上 AI 服务的真机测试版，署名和地点为测试示例。

## 功能截图

News on Air 原名 onAir。以下为 Pixel 9a 和 iPhone 真机画面，部分旧版截图仍显示原名。点击截图可查看大图。

**1.2.0 真机实测**　[切换快讯译文与原文](docs/screenshots/README.md#pixel-12) · [选取和高亮正文](docs/screenshots/highlight.png) · [核对媒体署名](docs/screenshots/article-credit.png) · [查看 Gemma 校对建议](docs/screenshots/proofreading.png)

<table>
  <tr>
    <td width="33%" align="center" valign="top">
      <a href="docs/screenshots/top-ten.png"><img src="docs/screenshots/previews/top-ten.jpg" width="100%" alt="Android · Pixel 9a · 十大头条"></a><br>
      <strong>十大头条</strong>
    </td>
    <td width="33%" align="center" valign="top">
      <a href="docs/screenshots/live.png"><img src="docs/screenshots/previews/live.jpg" width="100%" alt="Android · Pixel 9a · 滚动快讯"></a><br>
      <strong>滚动快讯</strong>
    </td>
    <td width="33%" align="center" valign="top">
      <a href="docs/screenshots/translation.png"><img src="docs/screenshots/previews/translation.jpg" width="100%" alt="Android · Pixel 9a · 翻译与原文"></a><br>
      <strong>翻译与原文</strong>
    </td>
  </tr>
  <tr>
    <td width="33%" align="center" valign="top">
      <a href="docs/screenshots/wire-translation.png"><img src="docs/screenshots/previews/wire-translation.jpg" width="100%" alt="Android · Pixel 9a · 快讯自动翻译"></a><br>
      <strong>快讯自动翻译</strong>
    </td>
    <td width="33%" align="center" valign="top">
      <a href="docs/screenshots/dismiss.png"><img src="docs/screenshots/previews/dismiss.jpg" width="100%" alt="Android · Pixel 9a · 左滑隐藏与撤销"></a><br>
      <strong>左滑隐藏与撤销</strong>
    </td>
    <td width="33%" align="center" valign="top">
      <a href="docs/screenshots/publisher-rating.png"><img src="docs/screenshots/previews/publisher-rating.jpg" width="100%" alt="Android · Pixel 9a · 查看评分所属媒体"></a><br>
      <strong>查看评分所属媒体</strong>
    </td>
  </tr>
  <tr>
    <td width="33%" align="center" valign="top">
      <a href="docs/screenshots/iphone-topics.png"><img src="docs/screenshots/previews/iphone-topics.jpg" width="100%" alt="iOS · iPhone · 选择兴趣"></a><br>
      <strong>选择兴趣</strong>
    </td>
    <td width="33%" align="center" valign="top">
      <a href="docs/screenshots/iphone-interests.png"><img src="docs/screenshots/previews/iphone-interests.jpg" width="100%" alt="iOS · iPhone · 个性化推荐"></a><br>
      <strong>个性化推荐</strong>
    </td>
    <td width="33%" align="center" valign="top">
      <a href="docs/screenshots/iphone-live.png"><img src="docs/screenshots/previews/iphone-live.jpg" width="100%" alt="iOS · iPhone · 快讯筛选"></a><br>
      <strong>快讯筛选</strong>
    </td>
  </tr>
  <tr>
    <td width="33%" align="center" valign="top">
      <a href="docs/screenshots/topics.png"><img src="docs/screenshots/previews/topics.jpg" width="100%" alt="Android · Pixel 9a · 兴趣订阅"></a><br>
      <strong>兴趣订阅</strong>
    </td>
    <td width="33%" align="center" valign="top">
      <a href="docs/screenshots/ratings.png"><img src="docs/screenshots/previews/ratings.jpg" width="100%" alt="Android · Pixel 9a · 评论与评分"></a><br>
      <strong>评论与评分</strong>
    </td>
    <td width="33%" align="center" valign="top">
      <a href="docs/screenshots/editor.png"><img src="docs/screenshots/previews/editor.jpg" width="100%" alt="Android · Pixel 9a · 创作编辑"></a><br>
      <strong>创作编辑</strong>
    </td>
  </tr>
</table>

**融入 [X 开源推荐算法](https://github.com/xai-org/x-algorithm)。** News on Air 根据收藏、评分、转发、评论和举报调整兴趣页与重点快讯。可以在设置中关闭个性化。[查看权重和隐私说明](docs/recommendations.md#中文说明)。

## 主要功能

News on Air 包含原生 iOS 和 Android 客户端、新闻采集与排名、账号与社区服务、新闻分享网站。可以下载后自行修改和部署。默认界面为英文，支持在设备能力允许时切换翻译与原文。

- 首页展示十条头条。点开后可阅读完整正文、查看图片和视频，翻译后点 **Show original** 可切回原文。原站无法读取时，应用会尝试同一事件的其他媒体报道，分别标明头条来源和实际正文来源。若仍无法取得完整报道，保留摘要和原站入口。
- 长按正文可跨段选取，支持复制、高亮、记笔记和分享摘录。点顶部荧光笔图标可查看和管理标注。分享会附上实际正文来源，私人笔记不会随摘录发送。标注按账号保存在当前设备。
- 在 **Interests** 或 **Search** 左滑普通媒体报道可标记为不感兴趣，点 **Undo** 可撤销。隐藏记录随账号同步。开启个性化时，相似报道的推荐优先级会降低。详见[推荐算法](docs/recommendations.md#中文说明)。
- 全球榜合并同一事件的跨地区搜索与媒体关注度，保留两小时展示期。24h Live 可按类别筛选，按系统语言自动翻译快讯标题与摘要，支持切回英文。翻译不可用时保留原文。用户可设置兴趣、推送和免打扰时间。
- 新闻的 1–10 分评分归给评分栏标出的实际报道媒体。多篇报道积累足够的读者反馈后，才会影响该媒体其他报道的排序。[评分机制](Service/community/video-ratings.md)
- 创作者有短、中、长三种稿件模板，可以编辑图片、上传视频和同步草稿。支持本地整理段落、拆分长段、项目符号、编号、引用和清除格式。经逐次确认后，可用 Cloudflare 上运行的 **Google Gemma 4** 校对稿件，预览后自行决定是否采用。读者可评论、评分、举报或导出带署名的图片和 PDF。
- 通过设备配对同步账号、兴趣、收藏和草稿。运营者自行管理审核、客服和数据。

### 从一张图开始写新闻

1. 在 **Write** 选择短讯（300 字）、报道（1000 字）或特写（2000 字），添加照片，点 **AI report**。多图稿件可选其中一张。选择英文、简体中文、繁体中文或设备语言。
2. 点 **Send selected photo** 后，Google Gemma 4 会先检查画面，再根据可见内容建议图注、标题、导语和细节段落。建议可以直接修改。选 **Use caption** 只改图注，选 **Use report** 同时采用标题、正文和图注。替换已有文字前会再次询问，采用后可撤销。
3. 在报道资料中填入已核实的城市或地区，地点可以留空。作者来自账号，公开署名需要通过原有创作者审核。最后编辑时间取自设备，与发布时间分开显示。事件发生时间和拍摄时间需要另行核实。避免公开住址或敏感的精确位置。
4. 配图能说明画面里有什么。人物身份、事件日期、发生地点、原因和影响需要另行核实，并在文中注明信息来源。预览后再提交审核。

每次点按确认才会为识图发送选定图片的压缩副本、语言和稿件类型。副本移除了 EXIF 信息，画面中的人脸、文字和地址仍可能识别个人。云草稿同步和发布审核独立进行。没有网络或额度时仍可手动写稿。

## 从源码在本机试用

下载 ZIP 并解压后，在项目根目录打开终端。也可以用 Git 克隆。以下命令使用 Node.js 24 和 npm。

```sh
git clone https://github.com/hulutu1987/News-on-Air.git
cd News-on-Air
npm ci --prefix Service
node Tools/smoke.mjs
```

已解压 ZIP 时跳过前两行。最后一条命令使用内存数据库检查本地服务、创建阅读会话并验证空白首页，结束后自动退出。无需登录云账号。

启动独立采集服务可运行 `NEWSMAN_PORTABLE_MEDIA=1 npm start --prefix Service`。在浏览器打开[健康检查](http://127.0.0.1:8790/health)，等待 updatedAt 出现时间。首次采集需要满足来源、时效和稿件数量要求，程序不会用测试稿填满首页。此模式主要审核媒体文字，只显示已核准的图片。Mac 用户可先运行 `node Service/safety/setup.mjs` 安装本地审核引擎，再运行 `npm start --prefix Service`。本地开发服务只监听回环地址。

## 编译与配置

| 目标 | 方式 |
| --- | --- |
| Android | 按 [Android 说明](Android/README.md) 安装 JDK 和 SDK。在 Android 目录运行 `./gradlew :app:assemblePreview` 可编译本地预览版，通过 USB 和 adb reverse 访问本机 8790 端口 |
| iPhone 或 iPad | 用 Xcode 打开 [FieldNews.xcodeproj](iOS/FieldNews.xcodeproj)，按 [iOS 说明](iOS/README.md) 配置自己的团队和签名。最低 iOS 18 |
| Mac | 安装 Xcode 和 Node.js 后运行 `./启动onAir.command` |
| 跨设备公网服务 | 按[完整部署步骤](Service/SELF_HOSTING.md) 配置自己的 Cloudflare 和 Firebase，包含采集、排名、社区 API 及网页四个服务 |

从源码自行编译时，默认的示例域名不会连接运营服务。直接下载的 Android APK 已连接 News on Air 云服务，可跳过本节。复制下方命令，把四个参数换成你自己的 Workers 子域名前缀、Firebase 项目 ID、应用标识和公开客服邮箱。首次保留 `--dry-run` 检查参数，确认后删除该选项再运行一次，自动改写两端和服务的对应配置。请在全新副本中执行。

```sh
node Tools/configure.mjs --tenant my-tenant --project my-project-id \
  --app-id org.example.reader --contact desk@example.org --dry-run
```

配置命令只修改本地源码。接着按[云端指南](Service/SELF_HOSTING.md)准备独立数据库、私密凭据和审核后台，再依次部署排名、API、网页及采集器。启用采集后运行 `node Tools/store-status.mjs` 检查站点并查看实际出刊时间。托管、模型和图片处理等第三方服务如有费用，由各服务商按实际使用计费。私钥、个人资料、数据库、会话和签名文件请勿上传到 GitHub。

新闻源见[媒体清单](Service/feeds/sources.mjs)，另有[社交来源](Service/feeds/social.md)、[正文提取](Reader/README.md)、[积分规则](Service/points.md)和[社区管理](Service/community/README.md)。使用 `npm test --prefix Service` 运行后端测试，部署所需依赖与本地构建命令见[开发说明](README.md#development)。

## 版权

Copyright (c) 2026 hulutu1987。News on Air 原创软件使用 [MIT 许可证](LICENSE)。允许免费使用、修改、部署、分发和商用。分发副本或软件的实质部分时，请保留版权声明及许可声明。第三方依赖、外部新闻、照片、视频和用户作品按[各自的权利和许可](THIRD_PARTY.md)处理。
