# 制作洛琪米看板娘角色包

在设置中心切到专业模式，搜索「角色扩展」，打开角色与台词工坊，点「选择角色包」。预览无误后点「应用角色包」。工坊保留一次「恢复上一次配置」机会。导入的图片和台词保存在当前资料库的设置中，更新程序不会改写角色包来源。

## 制作方法

准备自己有权使用的透明 PNG。每张宽高均不超过 2048 像素，建议 512 像素。把图片转为 Base64 数据放进 UTF-8 JSON。整个文件不超过 3 MB。下例的省略部分需要替换为图片的完整编码。

```json
{
  "format": "roxymi.mascot/1",
  "name": "雪团",
  "portraits": {"guide": "data:image/png;base64,……"},
  "dialogues": {"guide": ["今天想看哪一部？"], "cheer": ["记好啦。"]}
}
```

必填名称和常态图 `guide`。可选 `pout` 鼓腮、`lecture` 讲解、`alert` 提醒、`fluster` 慌张、`helpless` 无奈、`cheer` 欢呼、`overpoke` 抗议、`plushie` 玩偶。缺图沿用常态图，缺台词保留默认对白。每个状态允许最多 60 句，每句最多 200 个字符。不要嵌入脚本、路径、网址或 HTML。

下面的 Node.js 示例可以保存为 `pack.cjs`，和 `guide.png` 等同名素材放在一起，在该目录运行 `node pack.cjs`。默认不覆盖同名文件。

```js
const fs = require("node:fs");
const portraits = {};
for (const key of "guide pout lecture alert fluster helpless cheer overpoke plushie".split(" ")) {
  const file = key+".png";
  if (fs.existsSync(file)) portraits[key]="data:image/png;base64,"+fs.readFileSync(file).toString("base64");
}
if (!portraits.guide) throw Error("缺少 guide.png");
const data=JSON.stringify({format:"roxymi.mascot/1",name:"雪团",portraits,dialogues:{guide:["今天想看哪一部？"]}});
if (Buffer.byteLength(data)>3145728) throw Error("文件过大，请先缩小图片。");
fs.writeFileSync("mascot.json",data,{flag:"wx"});
```
