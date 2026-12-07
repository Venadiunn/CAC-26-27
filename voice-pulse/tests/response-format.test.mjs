import assert from 'node:assert/strict';
import test from 'node:test';
import { responseBlocks, responseRuns } from '../lib/response-format.ts';

test('AI paragraphs, numbered steps and the next step remain distinct blocks', () => {
  const blocks = responseBlocks('Track your results:\n\n1. **Count items** – Record each day.\n2. **Reflect** – Discuss results.\n\n**Next step:** Make a log.');
  assert.deepEqual(blocks.map(b=>b.kind),['paragraph','item','item','paragraph']);
  assert.equal(blocks[1].marker,'1.');
  assert.deepEqual(responseRuns(blocks[1].text),[{kind:'bold',text:'Count items'},{kind:'plain',text:' – Record each day.'}]);
  assert.equal(responseRuns(blocks[3].text)[0].text,'Next step:');
});

test('formatting supports headings and bullets while HTML and links remain inert text', () => {
  const blocks = responseBlocks('# Project\n- Use `paper`\n\n<script>alert(1)</script> [link](javascript:alert)');
  assert.equal(blocks[0].kind,'heading');
  assert.equal(blocks[1].marker,'•');
  assert.equal(responseRuns(blocks[1].text)[1].kind,'code');
  assert.equal(blocks[2].text,'<script>alert(1)</script> [link](javascript:alert)');
});

test('italic labels render without literal markers and comparison tables have structured cells', () => {
  assert.deepEqual(responseRuns('*Example:* A project.'), [{kind:'italic',text:'Example:'},{kind:'plain',text:' A project.'}]);
  const blocks=responseBlocks('Compare options:\n\n| Idea | Effort |\n| --- | --- |\n| Reuse shelf | Low |\n| Paper bins | Moderate |\n\nNext step.');
  assert.deepEqual(blocks[1],{kind:'table',headers:['Idea','Effort'],rows:[['Reuse shelf','Low'],['Paper bins','Moderate']]});
  assert.equal(blocks[2].text,'Next step.');
  assert.equal(responseBlocks('| broken | row |\n| no divider | here |')[0].kind,'paragraph');
  assert.deepEqual(responseBlocks('One paragraph.\n\n---\n\nAnother paragraph.').map((block)=>block.text),['One paragraph.','Another paragraph.']);
});
