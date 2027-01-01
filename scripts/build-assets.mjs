// 从本地 Skill 源文件生成前端内置资产。不会读取任何用户数据或密钥。
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '..');
const skillPath = path.resolve(projectRoot, '../personal-advisory-council/SKILL.md');
const outputPath = path.resolve(projectRoot, 'js/skill-content.js');

function stripFrontmatter(markdown) {
  if (!markdown.startsWith('---')) return markdown;
  const end = markdown.indexOf('\n---', 3);
  if (end === -1) return markdown;
  const after = markdown.indexOf('\n', end + 4);
  return (after === -1 ? '' : markdown.slice(after + 1)).replace(/^\s+/, '');
}

const source = await readFile(skillPath, 'utf8');
const body = stripFrontmatter(source).trimStart();
const output = `// 此文件由 scripts/build-assets.mjs 从 ../personal-advisory-council/SKILL.md 自动生成，请勿手工修改。\n// 仅包含 Skill 指令文本，不包含任何用户数据或 API Key。\nexport const SKILL_MD = ${JSON.stringify(body)};\n`;
await writeFile(outputPath, output, 'utf8');
console.log(`已生成 js/skill-content.js（${body.length} 字符）`);
