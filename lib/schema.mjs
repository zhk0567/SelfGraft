/**
 * 极简 JSON Schema 子集校验器（零依赖）。
 * 支持：type / required / properties / additionalProperties / items / enum / const /
 *      pattern / minLength / maxLength / minItems / maxItems / minimum / maximum
 * 复杂关键字（oneOf/anyOf/$ref/format）一律视为通过——schema 是文档 + 底线校验，不是完整实现。
 */
export function validateSchema(schema, data, label = '$') {
  const errors = [];
  walk(schema, data, label, errors);
  return errors;
}

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (Number.isInteger(v)) return 'integer';
  return typeof v;
}

function typeOk(want, v) {
  const t = typeOf(v);
  if (want === 'number') return t === 'number' || t === 'integer';
  if (want === 'integer') return t === 'integer';
  return t === want;
}

function walk(s, d, p, errors) {
  if (!s || typeof s !== 'object') return;

  if (s.type) {
    const wants = Array.isArray(s.type) ? s.type : [s.type];
    if (!wants.some((w) => typeOk(w, d))) {
      errors.push(`${p}: 期望 ${wants.join('|')}，实际 ${typeOf(d)}`);
      return;
    }
  }

  if (s.const !== undefined && d !== s.const) {
    errors.push(`${p}: 必须等于 ${JSON.stringify(s.const)}`);
  }

  if (Array.isArray(s.enum) && !s.enum.includes(d)) {
    errors.push(`${p}: ${JSON.stringify(d)} 不在枚举 [${s.enum.join(', ')}] 内`);
  }

  if (typeof d === 'string') {
    if (s.minLength !== undefined && d.length < s.minLength) errors.push(`${p}: 长度 ${d.length} < ${s.minLength}`);
    if (s.maxLength !== undefined && d.length > s.maxLength) errors.push(`${p}: 长度 ${d.length} > ${s.maxLength}`);
    if (s.pattern && !new RegExp(s.pattern).test(d)) errors.push(`${p}: 不匹配 /${s.pattern}/`);
  }

  if (typeof d === 'number') {
    if (s.minimum !== undefined && d < s.minimum) errors.push(`${p}: ${d} < ${s.minimum}`);
    if (s.maximum !== undefined && d > s.maximum) errors.push(`${p}: ${d} > ${s.maximum}`);
  }

  if (Array.isArray(d)) {
    if (s.minItems !== undefined && d.length < s.minItems) errors.push(`${p}: 至少 ${s.minItems} 项，实际 ${d.length}`);
    if (s.maxItems !== undefined && d.length > s.maxItems) errors.push(`${p}: 最多 ${s.maxItems} 项，实际 ${d.length}`);
    if (s.items) d.forEach((v, i) => walk(s.items, v, `${p}[${i}]`, errors));
  }

  if (d && typeof d === 'object' && !Array.isArray(d)) {
    for (const r of s.required || []) {
      if (!(r in d) || d[r] === undefined) errors.push(`${p}: 缺少必填字段 ${r}`);
    }
    const props = s.properties || {};
    for (const [k, sub] of Object.entries(props)) {
      // undefined 等同缺失：调用方常常直接塞 scan 的 undefined 字段，不该因此报类型错
      if (k in d && d[k] !== undefined) walk(sub, d[k], `${p}.${k}`, errors);
    }
    if (s.additionalProperties === false) {
      for (const k of Object.keys(d)) {
        if (!(k in props)) errors.push(`${p}: 多余字段 ${k}`);
      }
    }
  }
}
