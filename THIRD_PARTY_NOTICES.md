# 第三方许可与使用边界

本文件记录 **GPT-SoVITS 阅读器**（下称“本扩展”）最终发布包中包含的第三方软件及其许可，
以及本扩展不覆盖、不授予的权利。

本扩展自身代码以 [MIT License](LICENSE) 发布。

---

## 1. 运行时依赖

发布包（`gpt-sovits-reader-<version>-chrome.zip`）内含以下第三方代码：

| 组件                                                           | 版本    | 许可证     | 版权                                              |
| -------------------------------------------------------------- | ------- | ---------- | ------------------------------------------------- |
| [@mozilla/readability](https://github.com/mozilla/readability) | 0.6.0   | Apache-2.0 | Copyright (c) 2010 Arc90 Inc                      |
| [dexie](https://github.com/dexie/Dexie.js)                     | 4.x     | Apache-2.0 | Copyright (c) 2014-2017 David Fahlander           |
| [pdfjs-dist](https://github.com/mozilla/pdf.js)                | 6.5.438 | Apache-2.0 | Copyright 2012 Mozilla Foundation                 |
| [react](https://github.com/facebook/react)                     | 19.x    | MIT        | Copyright (c) Meta Platforms, Inc. and affiliates |
| [react-dom](https://github.com/facebook/react)                 | 19.x    | MIT        | Copyright (c) Meta Platforms, Inc. and affiliates |
| [zustand](https://github.com/pmndrs/zustand)                   | 5.x     | MIT        | Copyright (c) 2019 Paul Henschel                  |

版本以 `pnpm-lock.yaml` 为准；发布前必须与实际构建依赖重新核对。

### Apache-2.0 组件

`@mozilla/readability`、`dexie` 与 `pdfjs-dist` 以 Apache License 2.0 授权。许可证全文见
[`licenses/Apache-2.0.txt`](licenses/Apache-2.0.txt)。

依 Apache-2.0 第 4 条，随发布包提供以下声明：

```
PDF.js

Copyright 2012 Mozilla Foundation

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```

```
Dexie.js

Copyright (c) 2014-2017 David Fahlander

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```

```
Readability

Copyright (c) 2010 Arc90 Inc

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```

### MIT 组件

React、React DOM、Zustand 的 MIT 许可证要求保留版权声明与许可声明。其完整声明随
对应 npm 包分发（`node_modules/<package>/LICENSE`），构建产物不剥离这些声明。

---

## 2. 本扩展不包含、不授权的内容

以下内容 **不在** 本扩展的 MIT 许可范围内，也不随发布包分发：

- **GPT-SoVITS 本体及其模型权重。** 本扩展不内置、不下载、不分发任何 TTS 模型、
  GPT/SoVITS 权重、说话人嵌入或参考音频。用户需自行部署
  [GPT-SoVITS](https://github.com/RVC-Boss/GPT-SoVITS)（其自身以 MIT 授权，模型与
  训练数据另受各自条款约束）。
- **第三方声音、角色包、名人或真人声音。** 本扩展不提供任何声音素材。
- **被朗读的网页正文、文章与用户上传文本。** 其版权归原作者或权利人所有。
- **Fabric 或其他第三方服务端软件。** 本扩展只是客户端，不授予这些服务的任何权利。

---

## 3. 声音克隆与内容使用边界

本扩展是**本地 TTS 客户端**，本身不具备判断授权的能力。使用者须自行确保：

1. 对所朗读的文本拥有使用权，或属于合理使用/法定许可范围；
2. 对参考音频及目标声音拥有明确授权，或该声音属于本人；
3. 不将合成语音用于冒充他人、欺诈、诽谤、伪造证据或其他违法用途；
4. 遵守所在司法辖区关于声音权、肖像权、个人信息保护与深度合成内容标识的规定
   （例如中国《互联网信息服务深度合成管理规定》要求对生成内容进行显著标识）。

**不得** 使用本扩展克隆未经授权的真人声音，尤其是公众人物、未成年人或无法自行
同意者的声音。

---

## 4. 与上游项目的关系

本扩展是独立第三方客户端，与 GPT-SoVITS 作者、Fabric 作者及任何模型提供方
**无隶属、合作或背书关系**。名称中出现的 “GPT-SoVITS” 仅用于说明兼容的接口协议。

---

## 5. 免责

本扩展按 MIT 许可“AS IS”提供，不附带任何明示或暗示担保。因使用本扩展产生的
声音权、著作权、隐私或数据合规责任，由使用者自行承担。代码许可的免责条款
不构成对第三方侵权行为的豁免。
