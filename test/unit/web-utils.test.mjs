/** HTML 实体解码与标签剥离（联网检索结果清洗） */
import test from "node:test";
import assert from "node:assert/strict";
import { decode, stripTags } from "../../src/lib/web.ts";

test("decode：常见实体全部还原", () => {
  assert.equal(decode("A&amp;B"), "A&B");
  assert.equal(decode("&lt;tag&gt;"), "<tag>");
  assert.equal(decode("&quot;引号&quot;"), '"引号"');
  assert.equal(decode("&#39;单引号&#39;"), "'单引号'");
  assert.equal(decode("&#20013;&#25991;"), "中文");
  assert.equal(decode("A&ensp;B&emsp;C&thinsp;D"), "A B C D");
  assert.equal(decode("·&middot;·"), "···");
  assert.equal(decode("a&nbsp;b"), "a b");
});

test("decode：无实体原样返回", () => {
  assert.equal(decode("普通文本123"), "普通文本123");
  assert.equal(decode(""), "");
});

test("stripTags：剥掉全部标签保留文本", () => {
  assert.equal(stripTags('<span class="x">文字<br>换行</span>'), "文字换行");
  assert.equal(stripTags('<a href="http://x">链接</a>'), "链接");
  assert.equal(stripTags("无标签"), "无标签");
});
