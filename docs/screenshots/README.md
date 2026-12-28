<p align="center"><a href="../../iOS/Resources/Assets.xcassets/AppIcon.appiconset/icon.png"><img src="../logo.png" width="96" height="96" alt="News on Air"></a></p>

# News on Air (NoA) · App tour / 使用图解

[English](../../README.md) · [简体中文](../../README.zh-CN.md) · [Android 1.3.2 APK / 安卓安装包](https://github.com/hulutu1987/News-on-Air/releases/download/v1.3.2/News-on-Air-1.3.2.apk) · [Logo and screenshots / 图标与截图下载](https://github.com/hulutu1987/News-on-Air/releases/download/v1.3.2/News-on-Air-Logo-and-Screenshots.zip)

Select a screenshot to open the full capture. **Top 10** shows News on Air 1.3.1 on a Pixel 9a. Earlier Android and iPhone screens may show the original name, onAir.

点击截图可查看原图。**十大头条**来自 Pixel 9a 上的 News on Air 1.3.1。较早的安卓和 iPhone 截图中仍可看到旧名 onAir。

<a id="reading-132"></a>
## News on Air 1.3.2 · Full articles / 热点全文

The Pixel 9a shows the original Guardian report. On iPhone, the headline comes from Reuters and the translated article comes from The Straits Times. The reader credits each outlet separately. Both devices ran 1.3.2 against the hosted feed. The Pixel used the internal signing key to keep its previous installation and data.

Pixel 9a 展示《卫报》英文原文。iPhone 上这条新闻的标题来自路透社，中文译文对应的报道来自《海峡时报》，阅读页分别标明来源。两台真机都使用 1.3.2 连接线上服务。为保留原有数据，Pixel 沿用了内部测试签名。

<table>
  <tr>
    <td align="center" valign="top"><a href="reader-132.png"><img width="206" src="previews/reader-132.jpg" alt="Pixel 9a · Original / 英文原文"></a><br><strong>Pixel 9a · Original / 英文原文</strong></td>
    <td align="center" valign="top"><a href="iphone-reader-132.png"><img width="324" src="previews/iphone-reader-132.jpg" alt="iPhone · Same event / 同一事件的其他报道"></a><br><strong>iPhone · Same event / 同一事件的其他报道</strong></td>
  </tr>
</table>

<a id="pixel-131"></a>
## News on Air 1.3.1 · Reading on Pixel 9a / 安卓真机阅读

**Android 17** · The screenshots show a separately installed build of the release code connected to the hosted service. Select **Show original** to compare the publisher’s language. For coverage supplied by a second newsroom, **Read original** opens the article and **Headline source** links to the outlet that supplied the headline.

手机使用 Android 17。以下截图来自独立包名的 1.3.1 实测版，使用正式版阅读代码，连接现有云服务。点 **Show original** 对照原文。若正文改由同一事件的其他媒体提供，文末的 **Read original** 打开正文来源，**Headline source** 打开标题来源。

<table>
  <tr>
    <td width="50%" align="center" valign="top"><a href="top-ten.png"><img width="255" src="previews/top-ten.jpg" alt="Pixel 9a · Top 10 · 十大头条"></a><br><strong>Top 10 · 十大头条</strong></td>
    <td width="50%" align="center" valign="top"><a href="reader-zh.png"><img width="255" src="previews/reader-zh.jpg" alt="Pixel 9a · Auto translation · 自动翻译"></a><br><strong>Auto translation · 自动翻译</strong></td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top"><a href="reader-en.png"><img width="255" src="previews/reader-en.jpg" alt="Pixel 9a · Original · 英文原文"></a><br><strong>Original · 英文原文</strong></td>
    <td width="50%" align="center" valign="top"><a href="reader-source.png"><img width="255" src="previews/reader-source.jpg" alt="Pixel 9a · Article credit · 正文与标题出处"></a><br><strong>Article credit · 正文与标题出处</strong></td>
  </tr>
</table>

**First translation** · Keep the app online while Android prepares its language model. Our Pixel 9a translated all 29 paragraphs of a lead story and 32 paragraphs of a second report supplied by another publisher. Check names and quotes against the original.

**首次翻译**　Android 准备语言模型时请保持联网。Pixel 9a 自动翻译了头条的 29 段正文和另一家媒体提供的 32 段同事件报道。人名和引语请对照原文。

**Upgrade check** · A separate app ID kept the existing private installation intact. We upgraded from 1.3.0 to 1.3.1 with the release signing key and reopened a saved draft. The public APK retains the package ID and signing certificate used by the earlier GitHub releases.

**覆盖验证**　为保护手机中使用另一签名的内部版，测试使用独立包名和正式签名，从 1.3.0 覆盖升级至 1.3.1，重新打开已保存的测试草稿。公开 APK 沿用 GitHub 正式版包名和签名。

**Language grouping** · We replayed two recorded feeds of real stories on the phone. Three reports from Reuters, China News Service and Sina about the same event collapsed into one entry with all three sources available. The replay used a fresh grouping of the first snapshot and the server’s original grouping of the second.

**多语言合并**　手机回放了两期真实新闻快照。第一期使用更新后的服务器规则重新分组，路透社、中新网和新浪报道同一事件的三篇新闻合为一条，仍可查看三家来源。第二期直接使用当时云端返回的分组。

<a id="pixel-13"></a>
## News on Air 1.3.0 · AI report / AI 识图写稿

These screens show a separate Android 1.3.0 test build on a Pixel 9a. The app sent the project’s own illustration to the live Google Gemma 4 service. The byline and location were supplied for the test.

以下画面来自 Pixel 9a 上独立安装的安卓 1.3.0 测试版，使用项目自有插画调用线上 Google Gemma 4 服务。署名和地点由测试程序预先填入。

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="ai-report-consent.png"><img src="previews/ai-report-consent.jpg" width="270" alt="Pixel 9a · AI report · 选择图片与语言"></a><br>
      <strong>1 · Send selected photo · 确认发送</strong>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="ai-report-review.png"><img src="previews/ai-report-review.jpg" width="270" alt="Pixel 9a · Review the caption, headline and story · 核对图注、标题和正文"></a><br>
      <strong>2 · Review report · 审阅初稿</strong>
    </td>
  </tr>
</table>

1. In **Write**, choose a template, add a photo and tap **AI report**. Pick one image and a language. Tap **Send selected photo** to send a compressed copy with the language and template. The app removes image metadata. Check the picture itself for private details.
2. In **Review report**, edit the caption, headline and story. Choose **Use caption** to keep your existing text or **Use report** to apply all three fields. Confirm any replacement. Tap **Undo** in the editor to restore the previous version.
3. Check names, dates and locations against your sources before publishing. The device records the last edit time. Add a confirmed reporting location in **Dateline** or leave it blank. Applying a draft does not publish it.

**中文操作步骤**

1. 进入 **Write**，选择模板，添加照片，点 **AI report**。选好一张图片和语言，点 **Send selected photo** 发送压缩副本、语言和模板类型。应用会移除图片元数据，请自行检查画面中是否有隐私信息。
2. 在 **Review report** 修改图注、标题和正文。点 **Use caption** 只采用图注，保留原稿文字。点 **Use report** 同时采用三项内容。替换已有内容需再次确认，点编辑器里的 **Undo** 可撤销。
3. 发布前请对照消息来源核实人名、日期和地点。设备记录的是最后编辑时间。**Dateline** 可填写核实过的报道地点，也可留空。采用初稿后仍由你决定是否提交审核。

<a id="pixel-12"></a>
## onAir 1.2.0 · Pixel 9a

These six captures show the Android 1.2.0 test build (17) on a Pixel 9a. The iPhone images in the tour below are from an earlier build. The iOS 1.2.0 release compiled without signing. Its new screens still need testing on an iPhone.

这六张图来自 Pixel 9a 上的 Android 1.2.0（17）测试版。下方的 iPhone 图来自较早版本。iOS 1.2.0 已完成无签名编译，新界面仍待 iPhone 真机验证。

### 24h Live · 快讯翻译

Tap **Show original** to see the English feed, then **Show translation** to return to the device language. Both actions were checked on the phone. Machine translations can misread headlines, so check the original before quoting a report.

点击 **Show original** 查看英文快讯，点击 **Show translation** 切回系统语言。两个操作都已在手机上验证。机器翻译可能误解标题，引用前请核对原文。

<a href="wire-translation.png"><img width="340" src="previews/wire-translation.jpg" alt="Pixel 9a · Translated updates · 快讯自动翻译"></a>

### Interests · 隐藏与恢复

Swipe left on a story to hide it. When personalization is enabled, this helps tune future recommendations. Tap **Undo** to restore the story and withdraw that signal.

在兴趣页左滑隐藏一篇报道。开启个性化时，这个动作会影响后续推荐。点 **Undo** 恢复报道并撤回这次反馈。

<a href="dismiss.png"><img width="340" src="previews/dismiss.jpg" alt="Pixel 9a · Swipe and undo · 左滑隐藏与撤销"></a>

### Story ratings · 评分归属

At the end of a story, check **Rating for** before choosing 1–10. The label names the publisher of the text you read. The screenshot shows the empty control. No rating was submitted during the capture. [How the ranking service uses ratings](../../Service/community/video-ratings.md)

在文末打分前，先看 **Rating for** 后面列出的正文媒体。图中的报道来自 IT Home，拍摄时没有提交评分。[了解媒体评分如何参与排序](../../Service/community/video-ratings.md)

<a href="publisher-rating.png"><img width="340" src="previews/publisher-rating.jpg" alt="Pixel 9a · Rate the publisher’s story · 查看评分所属媒体"></a>

### Reading · 摘录与来源

Press and hold, then drag the handles across paragraphs and select **Highlight**. Tap the highlighter to revisit saved passages. Notes stay on the current device and are private to the signed-in account.

长按正文拖动选区，选择 **Highlight** 跨段高亮。点击顶部的荧光笔查看保存的段落。私人笔记只保存在当前设备，按账号隔离。

<a href="highlight.png"><img width="740" src="previews/highlight.jpg" alt="Pixel 9a · Highlight a passage · 跨段高亮"></a>

When the headline and article come from different publishers, the reader links both. In this example BBC Sport supplied the headline and Al Jazeera supplied the report.

如果标题和正文来自不同媒体，文末会列出两个链接。图中标题来自 BBC Sport，正文来自 Al Jazeera。

<a href="article-credit.png"><img width="740" src="previews/article-credit.jpg" alt="Pixel 9a · Headline and article credits · 标题和正文来源"></a>

### Write · 校对建议

This is the review dialog for a test draft. Compare the suggestion with the original before choosing **Apply changes** or **Discard**. Check names, quotes and numbers yourself.

图中是测试稿的校对对话框。先核对建议和原文中的人名、引语和数字，再决定是否用 **Apply changes** 采用建议，或用 **Discard** 放弃。

<a href="proofreading.png"><img width="360" src="previews/proofreading.png" alt="Pixel 9a · Review a suggested edit · 校对前后对照"></a>

---

## 1. Top 10 · 十大头条

**News on Air 1.3.1** · The header uses **NoA** when space is limited.

空间不足时，页首使用简称 **NoA**。

Open **Home** and select a headline to read the report and see the credited publisher.

在 **Home** 点开头条，阅读报道并查看媒体署名。

<a href="top-ten.png"><img width="340" src="previews/top-ten.jpg" alt="Pixel 9a · Top 10 · 十大头条"></a>

*Pixel 9a*

## 2. 24h Live · 滚动快讯

Open **24h Live** for a chronological list of headlines, sources and local publication times.

打开 **24h Live**，按时间浏览快讯、媒体来源和当地发布时间。

<a href="live.png"><img width="340" src="previews/live.jpg" alt="Pixel 9a · 24h Live · 滚动快讯"></a>

*Pixel 9a*

## 3. Translation · 翻译与原文

On a translated story, tap **Show original** to check the publisher’s wording.

在译文页点 **Show original**，核对报道原文。

<a href="translation.png"><img width="340" src="previews/translation.jpg" alt="Pixel 9a · Translation · 翻译与原文"></a>

*Pixel 9a*

## 4. Choose topics · 选择兴趣

In **Interests**, tap **Edit topics**, choose the subjects you follow and tap **Save**.

进入 **Interests**，点 **Edit topics**，勾选想看的类别并点 **Save**。

<a href="iphone-topics.png"><img width="440" src="previews/iphone-topics.jpg" alt="iPhone · Choose topics · 选择兴趣"></a>

*iPhone*

## 5. Your feed · 个性化推荐

Select **All** to browse your chosen topics together, or tap a topic to narrow the list. This example follows World, Business, Society and Politics.

选择 **All** 查看全部已订阅类别，也可以点单个分类筛选。图中的测试账号关注国际、财经、社会和政治。

<a href="iphone-interests.png"><img width="440" src="previews/iphone-interests.jpg" alt="iPhone · Your feed · 个性化推荐"></a>

*iPhone*

## 6. Live filters · 快讯筛选

In **24h Live**, select multiple topics to follow them together. This view combines entertainment and anime news.

在 **24h Live** 中同时选择多个类别。图中只保留娱乐和动漫快讯。

<a href="iphone-live.png"><img width="440" src="previews/iphone-live.jpg" alt="iPhone · Live filters · 快讯筛选"></a>

*iPhone*

## 7. Interests · 兴趣订阅

Choose the subjects to include in **Interests**. You can change the selection at any time.

选择要在 **Interests** 中显示的新闻类别，之后也可以随时调整。

<a href="topics.png"><img width="340" src="previews/topics.jpg" alt="Pixel 9a · Interests · 兴趣订阅"></a>

*Pixel 9a*

## 8. Ratings · 评论与评分

Scroll to the bottom of a story to join the discussion or give the story a score from 1 to 10.

在报道底部参与评论，或为新闻打出 1 到 10 分。

<a href="ratings.png"><img width="340" src="previews/ratings.jpg" alt="Pixel 9a · Ratings · 评论与评分"></a>

*Pixel 9a*

## 9. Editor · 创作编辑

Open **Write** to choose a report length, set the topic and write a headline and story.

打开 **Write**，选择稿件长度和分类，再填写标题与正文。

<a href="editor.png"><img width="340" src="previews/editor.jpg" alt="Pixel 9a · Editor · 创作编辑"></a>

*Pixel 9a*

[Back to News on Air / 返回项目主页](../../README.md)
