import { recordSurveyCheck } from './src/data/survey-check.ts';

const segments = [
  { id: 'north-slope', name: '北坡', grid: 'G71N', start: 116, finish: 238 },
  { id: 'ridge', name: '山脊', grid: 'G72', start: 238, finish: 351 },
  { id: 'east-valley', name: '东谷', grid: 'G73E', start: 351, finish: 127 },
];

export function renderProfile(container) {
  const list = document.createElement('ol');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  for (const segment of segments) {
    const row = document.createElement('li');
    row.textContent = `${segment.name}：${segment.start} 至 ${segment.finish} 米 `;
    const check = document.createElement('button');
    check.type = 'button';
    check.textContent = `登记${segment.name}复测`;
    check.addEventListener('click', () => {
      try {
        recordSurveyCheck(segment);
        status.textContent = `${segment.name}复测已登记，测绘布方可办理 ${segment.grid}。`;
      } catch {
        status.textContent = '无法保存复测记录，请检查浏览器存储后重试。';
      }
    });
    row.append(check);
    list.append(row);
  }
  container.replaceChildren(list, status);
}
