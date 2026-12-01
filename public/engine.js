// Natiq sentence engine: turns signed words (like "i renew license") into full sentences.
// Runs entirely in the browser: no internet, no quota, instant. Rules for English and Arabic.
// To teach it more words, add them to the word tables below.
(() => {
  const uniq = a => [...new Set(a)].filter(Boolean);
  const cap = s => s.replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase());

  // ============================== ENGLISH ==============================
  const E = {
    // nouns that take "my" (a person's own things)
    poss: new Set('license licence id card passport documents document papers certificate address name car vehicle photo phone insurance registration plate number title'.split(' ')),
    // nouns that take "the"
    def: new Set('window fee fees form test exam line counter office desk manager cashier bathroom restroom receipt payment application price cost'.split(' ')),
    // nouns that take "a / an"
    indef: new Set('appointment copy replacement question'.split(' ')),
    // verbs that act on something you already own: "renew MY license"
    possVerbs: new Set('renew replace change update pay check show print submit cancel transfer register fix'.split(' ')),
    // verbs that get something new: "get A license"
    newVerbs: new Set('get take schedule book apply find make start see speak talk ask wait go learn'.split(' ')),
    phrase: { apply: 'apply for', go: 'go to', wait: 'wait for', speak: 'speak to', talk: 'talk to', see: 'see', ask: 'ask about' },
  };
  const art = w => /^[aeiou]/.test(w) ? 'an' : 'a';
  function enNP(t, mode) { // mode: poss | new | the
    if (!t.length) return '';
    const head = t[t.length - 1], phrase = t.join(' ');
    if (/^(my|the|a|an|your|this|that)$/.test(t[0])) return phrase;
    if (E.def.has(head)) return 'the ' + phrase;
    if (E.indef.has(head)) return art(phrase) + ' ' + phrase;
    if (E.poss.has(head)) {
      if (mode === 'poss') return 'my ' + phrase;
      if (mode === 'the') return 'the ' + phrase;
      if (/s$/.test(head)) return 'my ' + phrase;                 // plural: "my documents"
      return (t[0] === 'new' ? 'a ' : art(phrase) + ' ') + phrase;
    }
    return phrase;
  }
  function en(tokens) {
    const w = tokens.map(x => String(x).toLowerCase().replace(/[^a-z0-9' -]/g, '').trim()).filter(Boolean);
    const t = w.filter(x => !['i', 'me', 'my', 'we', 'please'].includes(x));
    if (!t.length) return [];
    const out = [], has = x => t.includes(x), rest = (x, n = 1) => t.slice(t.indexOf(x) + n);
    if (t[0] === 'name' && t.length > 1) return ['My name is ' + cap(t.slice(1).join(' ')) + '.'];
    if (has('thank') || has('thanks')) return ['Thank you.'];
    if (t[0] === 'where' && t.length > 1) return ['Where is ' + enNP(t.slice(1), 'the') + '?'];
    if (t[0] === 'how') {
      const r = t.slice(1);
      if (r.includes('much') || r.some(x => ['cost', 'price', 'fee', 'fees'].includes(x))) return ['How much does it cost?'];
      if (r.some(x => ['long', 'wait', 'time'].includes(x))) return ['How long will it take?'];
      const vi = r.findIndex(x => E.possVerbs.has(x) || E.newVerbs.has(x));
      if (vi >= 0) { const v = r[vi]; return ['How do I ' + (E.phrase[v] || v) + ' ' + enNP(r.slice(vi + 1), E.possVerbs.has(v) ? 'poss' : 'new') + '?']; }
    }
    if (t[0] === 'when' && t.length > 1) return ['When is ' + enNP(t.slice(1), 'the') + '?'];
    if (t[0] === 'what' && t.length > 1) {
      if (t.some(x => ['documents', 'papers', 'document', 'bring'].includes(x))) return ['What documents do I need?'];
      return ['What is ' + enNP(t.slice(1), 'the') + '?'];
    }
    if (has('lost') || has('lose')) { const k = has('lost') ? 'lost' : 'lose', o = rest(k); if (o.length) return ['I lost ' + enNP(o, 'poss') + '.', 'I need a replacement ' + o.join(' ') + '.']; }
    if (has('expired') || has('expire')) {
      const k = has('expired') ? 'expired' : 'expire', o = t.filter(x => x !== k);
      if (o.length) return ['My ' + o.join(' ') + ' expired.', 'I need to renew my ' + o.join(' ') + '.'];
    }
    if (has('have')) {
      const o = rest('have'), neg = t.some(x => ['not', 'no', 'dont', "don't"].includes(x)), o2 = o.filter(x => !['not', 'no', 'dont', "don't"].includes(x));
      if (o2.length) return [neg ? 'I do not have ' + enNP(o2, 'poss') + '.' : 'I have ' + enNP(o2, 'poss') + '.'];
    }
    if (t[0] === 'help') { const r = t.slice(1); return r.length ? ['Can you help me ' + r.join(' ') + '?'] : ['Can you help me?']; }
    const vi = t.findIndex(x => ['need', 'want'].includes(x) ? false : (E.possVerbs.has(x) || E.newVerbs.has(x)));
    if (vi >= 0) {
      const v = t[vi], obj = t.slice(vi + 1).filter(x => !['need', 'want'].includes(x)), P = ((E.phrase[v] || v) + ' ' + enNP(obj, E.possVerbs.has(v) ? 'poss' : 'new')).trim();
      out.push('I want to ' + P + '.', 'I need to ' + P + '.', 'Can you help me ' + P + '?');
      return uniq(out);
    }
    if (t[0] === 'need' || t[0] === 'want') { const o = t.slice(1); if (o.length) return ['I ' + t[0] + ' ' + enNP(o, 'new') + '.']; }
    // only nouns: offer the three most useful sentences
    const head = t[t.length - 1];
    if (E.poss.has(head) || E.def.has(head) || E.indef.has(head)) {
      out.push('I need ' + enNP(t, 'new') + '.', E.indef.has(head) ? 'Where can I get ' + enNP(t, 'new') + '?' : 'Where is ' + enNP(t, 'the') + '?');
      if (E.poss.has(head)) out.push('I have ' + enNP(t, 'poss') + '.');
    }
    return uniq(out);
  }

  // ============================== ARABIC ==============================
  const norm = s => String(s).replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  const A = {
    masdar: { 'تجديد': 'تجديد', 'دفع': 'دفع', 'سداد': 'سداد', 'تغيير': 'تغيير', 'استخراج': 'استخراج', 'حجز': 'حجز', 'نقل': 'نقل', 'ترخيص': 'ترخيص', 'تسجيل': 'تسجيل', 'استبدال': 'استبدال', 'الغاء': 'إلغاء', 'تحديث': 'تحديث', 'تقديم': 'تقديم', 'استلام': 'استلام', 'طباعه': 'طباعة', 'فحص': 'فحص' },
    poss: { 'رخصه': ['رخصة', 'رخصتي'], 'بطاقه': ['بطاقة', 'بطاقتي'], 'هويه': ['هوية', 'هويتي'], 'اسم': ['اسم', 'اسمي'], 'عنوان': ['عنوان', 'عنواني'], 'سياره': ['سيارة', 'سيارتي'], 'مركبه': ['مركبة', 'مركبتي'], 'اوراق': ['أوراق', 'أوراقي'], 'مستندات': ['مستندات', 'مستنداتي'], 'شهاده': ['شهادة', 'شهادتي'], 'جواز': ['جواز', 'جوازي'], 'صوره': ['صورة', 'صورتي'], 'رقم': ['رقم', 'رقمي'], 'هاتف': ['هاتف', 'هاتفي'], 'لوحه': ['لوحة', 'لوحتي'], 'تامين': ['تأمين', 'تأميني'], 'قياده': ['قيادة', 'قيادتي'], 'ميلاد': ['ميلاد', 'ميلادي'] },
    def: { 'شباك': 'الشباك', 'رسوم': 'الرسوم', 'نموذج': 'النموذج', 'استماره': 'الاستمارة', 'اختبار': 'الاختبار', 'مكتب': 'المكتب', 'موظف': 'الموظف', 'خزينه': 'الخزينة', 'حمام': 'الحمام', 'طابور': 'الطابور', 'مدير': 'المدير', 'ايصال': 'الإيصال', 'نتيجه': 'النتيجة', 'تكلفه': 'التكلفة', 'سعر': 'السعر', 'مبلغ': 'المبلغ' },
    indef: { 'موعد': 'موعد', 'نسخه': 'نسخة', 'سؤال': 'سؤال', 'سوال': 'سؤال' },
  };
  function arNP(orig, key, mode) { // mode: poss | new | the
    if (!key.length) return '';
    const parts = orig.map((o, i) => {
      const k = key[i], last = i === key.length - 1;
      if (A.def[k]) return A.def[k];
      if (A.indef[k]) return A.indef[k];
      if (A.poss[k]) {
        if (mode === 'poss' && last) return A.poss[k][1];
        if (mode === 'the') return 'ال' + A.poss[k][0];
        return A.poss[k][0];
      }
      return o;
    });
    // "شهادة ميلاد" -> "شهادة الميلاد"
    return parts.join(' ').replace(/^(شهادة) ميلادي?$/, (m, a) => mode === 'poss' ? 'شهادة ميلادي' : 'شهادة الميلاد');
  }
  function ar(tokens) {
    const orig0 = tokens.map(x => String(x).replace(/[؟?.!,،]/g, '').trim()).filter(Boolean);
    const keep = orig0.map((o, i) => [o, norm(o)]).filter(([o, k]) => k !== 'انا');
    const orig = keep.map(x => x[0]), key = keep.map(x => x[1]);
    if (!key.length) return [];
    const at = k => key.indexOf(k), restO = i => orig.slice(i + 1), restK = i => key.slice(i + 1);
    if (key[0] === 'اسمي' || (key[0] === 'اسم' && key.length > 1)) return ['اسمي ' + orig.slice(1).join(' ') + '.'];
    if (key.includes('شكرا')) return ['شكرًا لك.'];
    if (key[0] === 'اين' && key.length > 1) return ['أين ' + arNP(restO(0), restK(0), 'the') + '؟'];
    if (key[0] === 'كم') {
      const r = restK(0);
      if (r.some(x => ['وقت', 'مده', 'انتظار'].includes(x))) return ['كم مدة الانتظار؟'];
      if (r.length) return ['كم ' + arNP(restO(0), r, 'the') + '؟'];
    }
    const lost = key.findIndex(k => ['فقدت', 'فقد', 'ضاع', 'ضاعت', 'ضيعت'].includes(k));
    if (lost >= 0 && key.length > 1) { const o = orig.filter((_, i) => i !== lost), kk = key.filter((_, i) => i !== lost); return ['فقدت ' + arNP(o, kk, 'poss') + '.', 'أحتاج إلى استبدال ' + arNP(o, kk, 'poss') + '.']; }
    const exp = key.findIndex(k => ['انتهت', 'منتهيه', 'منتهي', 'انتهاء', 'انتهي'].includes(k));
    if (exp >= 0 && key.length > 1) { const o = orig.filter((_, i) => i !== exp), kk = key.filter((_, i) => i !== exp); return ['انتهت صلاحية ' + arNP(o, kk, 'poss') + '.', 'أريد تجديد ' + arNP(o, kk, 'poss') + '.']; }
    const hv = at('معي');
    if (hv >= 0 && key.length > 1) { const o = orig.filter((_, i) => i !== hv && !['ليس', 'لا'].includes(key[i])), kk = key.filter((_, i) => i !== hv && !['ليس', 'لا'].includes(key[i])); const neg = key.some(k => ['ليس', 'لا'].includes(k)); if (kk.length) return [(neg ? 'ليس معي ' : 'معي ') + arNP(o, kk, 'poss') + '.']; }
    if (key[0] === 'مساعده') return ['هل يمكنك مساعدتي؟'];
    const mi = key.findIndex(k => A.masdar[k]);
    if (mi >= 0) {
      const o = orig.filter((_, i) => i > mi && !['اريد', 'احتاج'].includes(key[i])), kk = key.filter((_, i) => i > mi && !['اريد', 'احتاج'].includes(key[i]));
      const P = (A.masdar[key[mi]] + ' ' + arNP(o, kk, 'poss')).trim();
      return uniq(['أريد ' + P + '.', 'أحتاج إلى ' + P + '.', 'هل يمكنك مساعدتي في ' + P + '؟']);
    }
    if (key[0] === 'اريد' || key[0] === 'احتاج') { const r = arNP(restO(0), restK(0), 'new'); if (r) return [(key[0] === 'اريد' ? 'أريد ' : 'أحتاج إلى ') + r + '.']; }
    const head = key[key.length - 1];
    if (A.poss[head] || A.def[head] || A.indef[head]) {
      const out = ['أحتاج إلى ' + arNP(orig, key, 'new') + '.', 'أين ' + arNP(orig, key, 'the') + '؟'];
      if (A.poss[head]) out.push('معي ' + arNP(orig, key, 'poss') + '.');
      return uniq(out);
    }
    return [];
  }

  window.NatiqEngine = { suggest: (tokens, lang) => { try { return (lang === 'ar' ? ar(tokens) : en(tokens)).slice(0, 3); } catch (e) { return []; } } };
})();
