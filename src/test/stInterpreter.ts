import type { Device, Project } from '../types';

type Scope = Record<string, boolean | number>;

interface StNode {
  kind: 'assign' | 'if';
  name?: string;
  expr?: string;
  condition?: string;
  thenNodes?: StNode[];
  elseNodes?: StNode[];
}

function stripComments(source: string): string {
  return source.replace(/\(\*[\s\S]*?\*\)/g, '');
}

function parseExpression(expr: string, scope: Scope): boolean | number {
  const js = expr
    .replace(/\bNOT\b/g, '!')
    .replace(/\bAND\b/g, '&&')
    .replace(/\bOR\b/g, '||')
    .replace(/\bTRUE\b/g, 'true')
    .replace(/\bFALSE\b/g, 'false')
    .replace(/\bINT_TO_REAL\s*\(/g, 'Number(')
    .replace(/\bREAL_TO_INT\s*\(/g, 'Math.trunc(');
  // Chỉ dùng cho code ST sinh bởi chính ứng dụng trong test.
  const fn = new Function('s', `with (s) { return (${js}); }`) as (
    scope: Scope,
  ) => boolean | number;
  return fn(scope);
}

function parseBlock(tokens: string[], start: number): { nodes: StNode[]; next: number } {
  const nodes: StNode[] = [];
  let index = start;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token === 'ELSE' || token === 'END_IF') break;

    const ifMatch = /^IF (.+) THEN$/.exec(token);
    if (ifMatch) {
      index += 1;
      const thenResult = parseBlock(tokens, index);
      let elseNodes: StNode[] = [];
      index = thenResult.next;
      if (tokens[index] === 'ELSE') {
        index += 1;
        const elseResult = parseBlock(tokens, index);
        elseNodes = elseResult.nodes;
        index = elseResult.next;
      }
      if (tokens[index] !== 'END_IF') {
        throw new Error(`Thiếu END_IF sau: ${token}`);
      }
      index += 1;
      nodes.push({
        kind: 'if',
        condition: ifMatch[1],
        thenNodes: thenResult.nodes,
        elseNodes,
      });
      continue;
    }

    const assign = /^([A-Za-z_]\w*)\s*:=\s*([\s\S]+)$/.exec(token);
    if (assign) {
      nodes.push({ kind: 'assign', name: assign[1], expr: assign[2] });
    }
    index += 1;
  }
  return { nodes, next: index };
}

function runNodes(nodes: StNode[], scope: Scope): void {
  for (const node of nodes) {
    if (node.kind === 'assign') {
      scope[node.name!] = parseExpression(node.expr!, scope);
    } else if (node.kind === 'if') {
      const condition = parseExpression(node.condition!, scope);
      runNodes(condition ? node.thenNodes! : node.elseNodes!, scope);
    }
  }
}

export interface StMachine {
  scope: Scope;
  scan: (inputs: Record<string, boolean | number>, reset?: boolean) => Scope;
  outputs: (project: Project) => Record<string, boolean | number>;
}

/**
 * Trình thông dịch nhỏ cho đúng tập con ST do `generateST` sinh ra
 * (gán biến, IF/ELSE, NOT/AND/OR, không có TON). Chỉ dùng trong test để so
 * sánh hành vi với bộ mô phỏng.
 */
export function createStMachine(stCode: string, project: Project): StMachine {
  const source = stripComments(stCode);
  const varStart = source.indexOf('VAR');
  const varEnd = source.indexOf('END_VAR');
  if (varStart < 0 || varEnd < 0) throw new Error('Không tìm thấy khối VAR');

  const scope: Scope = {};
  const declarations = source.slice(varStart + 3, varEnd).split(';');
  for (const declaration of declarations) {
    const match =
      /^\s*([A-Za-z_]\w*)(?:\s+AT\s+[^\s:]+)?\s*:\s*([A-Za-z_]\w*)(?:\s*:=\s*([^;]+))?\s*$/.exec(
        declaration,
      );
    if (!match) continue;
    const [, name, type, initial] = match;
    if (type === 'BOOL') {
      scope[name] = initial?.trim().toUpperCase() === 'TRUE';
    } else if (type === 'INT' || type === 'REAL') {
      scope[name] = initial === undefined ? 0 : Number(initial.trim());
    }
  }

  // PLC khởi động ảnh đầu ra ở trạng thái an toàn (mặc định FALSE/min).
  for (const device of project.devices) {
    if (device.signal === 'DO') {
      scope[device.tag] = device.safeState ?? false;
    } else if (device.signal === 'AO') {
      scope[device.tag] = device.safeValue ?? device.range?.min ?? 0;
    }
  }

  const executable = source.slice(varEnd + 'END_VAR'.length);
  // Code ST do ứng dụng sinh ra đặt mỗi câu lệnh trên một dòng, nên tách theo
  // dòng để xử lý được IF lồng nhau (dấu ';' không xuất hiện sau THEN).
  const tokens = executable
    .replace(/^[ \t]*PROGRAM\s+Main\s*$/gm, '')
    .replace(/^[ \t]*END_PROGRAM\s*$/gm, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/;\s*$/, '').trim())
    .filter((line) => line.length > 0);
  const program = parseBlock(tokens, 0).nodes;

  const scan = (inputs: Record<string, boolean | number>, reset = false): Scope => {
    for (const [name, value] of Object.entries(inputs)) scope[name] = value;
    scope.Reset_EStop = reset;
    runNodes(program, scope);
    return { ...scope };
  };

  const outputs = (target: Project): Record<string, boolean | number> => {
    const result: Record<string, boolean | number> = {};
    for (const device of target.devices) {
      if (device.signal === 'DO' || device.signal === 'AO') {
        result[device.tag] = scope[device.tag];
      }
    }
    return result;
  };

  return { scope, scan, outputs };
}
