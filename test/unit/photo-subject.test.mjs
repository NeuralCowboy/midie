/** 照片兜底主体提取：本句实体 → 城市 → 名词短语 → 回溯历史 */
import test from "node:test";
import assert from "node:assert/strict";
import { findPhotoSubject } from "../../src/lib/photo-subject.ts";

test("本句有实体后缀 → 直接用", () => {
  assert.equal(findPhotoSubject("有黄鹤楼的照片吗", []), "黄鹤楼");
  assert.equal(findPhotoSubject("给我看看湖南博物院的展品", []), "湖南博物院");
});

test("本句无实体但有城市名 → 用城市", () => {
  assert.equal(findPhotoSubject("大连的照片", []), "大连");
  assert.equal(findPhotoSubject("武汉有什么好看的城市夜景照片", []), "武汉"); // 无实体后缀 → 城市
});

test("剥掉看图意图词后的名词短语", () => {
  assert.equal(findPhotoSubject("给我看看热干面", []), "热干面");
});

test("追问无主体 → 回溯最近对话找城市", () => {
  const hist = [{ role: "user", content: "规划一个大连三天游玩的计划" }];
  assert.equal(findPhotoSubject("照片呢", hist), "大连");
  assert.equal(findPhotoSubject("有照片吗", hist), "大连");
});

test("追问无主体 → 回溯对话找实体（含「的」碎句降级为城市）", () => {
  const hist1 = [{ role: "user", content: "湖南博物院马王堆汉墓很有意思" }];
  assert.equal(findPhotoSubject("有照片吗", hist1), "湖南博物院");
  const hist2 = [{ role: "user", content: "想去武汉的黄鹤楼看看" }];
  // 「武汉的黄鹤楼」含「的」→ 碎句降级，用城市名「武汉」
  assert.equal(findPhotoSubject("照片呢", hist2), "武汉");
});

test("完全无主体 → 空串", () => {
  assert.equal(findPhotoSubject("有照片吗", []), "");
});
