import type { ReactNode } from 'react';
import type { Product } from './core-types';

export type ArtKind = 'boots' | 'socks' | 'shirt' | 'mug' | 'cap' | 'tote' | 'giftcard' | 'box' | 'jacket' | 'shoes' | 'kettle' | 'grinder' | 'coffee' | 'pot' | 'seeds' | 'shears' | 'gloves' | 'planter' | 'pillow' | 'rug' | 'mat';

/**
 * Every product is one outline plus a little detail. The outline is also the
 * shadow left on the pegboard when the product is gone, so it must read alone.
 * All drawings are original and sit in a 200 x 200 box, hanging from (100, 8).
 */
const OUTLINE: Record<ArtKind, string> = {
  boots:
    'M52 26 Q52 18 60 18 L110 18 Q118 18 118 26 L120 92 Q122 108 142 114 Q178 124 182 152 L183 174 Q183 182 175 182 L104 182 L97 174 L88 182 L52 182 Q45 182 45 174 L46 150 Q54 122 52 92 Z',
  socks:
    'M62 22 Q62 14 70 14 L118 14 Q126 14 126 22 L126 98 Q126 108 134 114 L164 138 Q182 154 169 173 Q155 191 134 178 L78 140 Q62 128 62 108 Z',
  shirt:
    'M70 22 Q100 44 130 22 L152 30 Q160 33 164 41 L186 84 L156 100 L148 86 L148 176 Q148 184 140 184 L60 184 Q52 184 52 176 L52 86 L44 100 L14 84 L36 41 Q40 33 48 30 Z',
  jacket:
    'M78 20 Q100 8 122 20 L150 30 Q160 34 164 46 L184 118 Q186 126 178 129 L164 134 Q156 136 153 128 L148 112 L148 176 Q148 184 140 184 L60 184 Q52 184 52 176 L52 112 L47 128 Q44 136 36 134 L22 129 Q14 126 16 118 L36 46 Q40 34 50 30 Z',
  shoes:
    'M22 84 Q22 74 32 76 Q48 82 66 72 Q74 68 80 76 Q98 102 130 108 Q178 114 182 140 L183 154 Q183 164 173 164 L30 164 Q19 164 19 153 Z',
  mug:
    'M40 44 L138 44 Q144 44 144 50 L144 64 Q182 60 182 98 Q182 138 141 138 L138 154 Q135 172 116 172 L62 172 Q43 172 40 154 L34 50 Q34 44 40 44 Z M144 82 L142 120 Q164 120 164 99 Q164 80 144 82 Z',
  cap:
    'M28 128 Q22 58 90 48 Q92 40 100 40 Q108 40 109 48 Q156 58 160 112 Q196 122 194 142 Q192 152 178 148 Q120 132 62 146 Q34 152 28 128 Z',
  tote:
    'M42 74 L66 74 Q64 16 100 16 Q136 16 134 74 L158 74 L168 176 Q168 184 160 184 L40 184 Q32 184 32 176 Z M80 74 L120 74 Q121 30 100 30 Q79 30 80 74 Z',
  giftcard:
    'M30 52 L170 52 Q182 52 182 64 L182 144 Q182 156 170 156 L30 156 Q18 156 18 144 L18 64 Q18 52 30 52 Z',
  kettle:
    'M74 62 Q76 44 94 44 L94 32 L106 32 L106 44 Q124 44 126 62 L130 70 Q182 62 178 112 Q174 146 143 145 L146 168 Q147 178 137 178 L63 178 Q53 178 54 168 L58 138 Q30 132 28 96 L20 72 L36 66 L44 96 Q46 116 61 118 L70 62 Z M133 88 L140 128 Q162 128 162 108 Q162 85 133 88 Z',
  grinder:
    'M58 52 L94 52 L94 24 L148 24 L148 14 L164 14 L164 46 L150 46 L148 36 L106 36 L106 52 L142 52 L128 92 L134 92 L138 172 Q138 182 128 182 L72 182 Q62 182 62 172 L66 92 L72 92 Z',
  coffee:
    'M58 22 L142 22 L142 46 L154 66 L154 172 Q154 182 144 182 L56 182 Q46 182 46 172 L46 66 L58 46 Z',
  pot:
    'M50 92 L92 92 L95 66 Q62 68 54 34 Q88 30 98 52 Q104 18 146 18 Q148 58 106 66 L106 92 L150 92 Q156 92 156 98 L154 116 Q153 122 147 122 L136 174 Q134 182 126 182 L74 182 Q66 182 64 174 L53 122 Q47 122 46 116 L44 98 Q44 92 50 92 Z',
  seeds:
    'M54 18 L146 18 Q152 18 152 24 L152 176 Q152 182 146 182 L54 182 Q48 182 48 176 L48 24 Q48 18 54 18 Z',
  shears:
    'M88 16 Q98 8 104 20 L112 78 L132 24 Q142 14 148 28 Q148 62 124 104 Q132 112 148 150 Q156 178 138 184 Q122 186 116 164 L104 122 L92 164 Q84 188 66 182 Q50 174 58 148 Q70 114 86 102 Q78 60 88 16 Z',
  gloves:
    'M62 184 Q54 184 54 176 L56 118 Q38 104 26 80 Q22 66 34 62 Q44 60 50 72 L64 90 L62 38 Q62 26 72 26 Q82 26 83 38 L86 78 L88 24 Q89 13 99 13 Q109 13 109 25 L110 78 L116 32 Q118 22 127 23 Q137 25 136 36 L132 84 L142 54 Q146 45 154 48 Q162 52 159 62 L144 122 L146 176 Q146 184 138 184 Z',
  planter:
    'M28 98 Q22 72 46 66 Q48 40 74 46 Q86 22 108 38 Q134 26 142 52 Q168 48 168 74 Q182 82 174 98 L180 98 Q186 98 186 104 L186 158 Q186 164 180 164 L172 164 L172 180 L154 180 L154 164 L46 164 L46 180 L28 180 L28 164 L20 164 Q14 164 14 158 L14 104 Q14 98 20 98 Z',
  pillow:
    'M26 38 Q34 22 52 30 Q100 42 148 30 Q166 22 174 38 Q180 52 172 66 Q162 104 172 142 Q182 160 172 172 Q160 184 144 176 Q100 164 56 176 Q38 184 28 172 Q18 160 28 142 Q38 104 28 66 Q20 52 26 38 Z',
  rug:
    'M34 22 L166 22 L166 164 L166 182 L158 182 L154 168 L150 182 L142 182 L138 168 L134 182 L126 182 L122 168 L118 182 L110 182 L106 168 L102 182 L94 182 L90 168 L86 182 L78 182 L74 168 L70 182 L62 182 L58 168 L54 182 L46 182 L42 168 L40 182 L34 182 Z',
  mat:
    'M44 40 L156 40 Q182 40 182 72 Q182 104 156 104 L156 164 Q156 172 148 172 L30 172 Q22 172 22 164 L22 72 Q22 40 44 40 Z',
  box:
    'M34 56 L100 32 L166 56 Q172 58 172 65 L172 148 Q172 155 166 157 L106 180 Q100 182 94 180 L34 157 Q28 155 28 148 L28 65 Q28 58 34 56 Z',
};

const BODY: Record<ArtKind, ReactNode> = {
  boots: (
    <>
      <path d={OUTLINE.boots} fill="#7d3f1f" transform="translate(-14 -6)" />
      <path d={OUTLINE.boots} fill="#a85a2c" />
      <path d="M118 26 L120 92 Q122 108 142 114 Q178 124 182 152 L160 152 Q150 132 118 124 Q100 118 100 92 L100 18 L110 18 Q118 18 118 26Z" fill="#bd6e3b" />
      <path d="M66 46 L90 46 L93 96 Q80 110 66 96 Z" fill="#3b2a22" />
      <path d="M45 166 L183 166 L183 174 Q183 182 175 182 L104 182 L97 174 L88 182 L52 182 Q45 182 45 174Z" fill="#2b2320" />
      <path d="M74 18 L74 6 Q74 2 78 2 L88 2 Q92 2 92 6 L92 18" fill="none" stroke="#3b2a22" strokeWidth="5" />
    </>
  ),
  socks: (
    <>
      <path d={OUTLINE.socks} fill="#c9d6d2" transform="translate(-14 4)" />
      <path d={OUTLINE.socks} fill="#fffefb" />
      <path d="M62 22 Q62 14 70 14 L118 14 Q126 14 126 22 L126 34 L62 34Z" fill="#1f6b57" />
      <path d="M62 46h64v12h-64z M62 70h64v12h-64z" fill="#1f6b57" />
      <path d="M62 108 Q62 128 78 140 L92 149 Q104 132 90 112 Q78 98 62 100Z" fill="#1f6b57" />
      <path d="M164 138 Q182 154 169 173 Q155 191 134 178 L130 175 Q132 146 156 132Z" fill="#1f6b57" />
    </>
  ),
  shirt: (
    <>
      <path d={OUTLINE.shirt} fill="#5b7fa6" />
      <path d="M70 22 Q100 44 130 22 L136 24 Q100 58 64 24Z" fill="#3f618a" />
      <path d="M52 86 L52 176 Q52 184 60 184 L72 184 L60 72Z M148 86 L148 176 Q148 184 140 184 L128 184 L140 72Z" fill="#4f7299" />
    </>
  ),
  jacket: (
    <>
      <path d={OUTLINE.jacket} fill="#d08a2e" />
      <path d="M52 80 L52 112 L47 128 Q44 136 36 134 L22 129 Q14 126 16 118 L36 46 Q40 36 46 32Z M148 80 L148 112 L153 128 Q156 136 164 134 L178 129 Q186 126 184 118 L164 46 Q160 36 154 32Z" fill="#b87522" />
      <path d="M78 20 Q100 8 122 20 L126 40 Q100 58 74 40Z" fill="#7d4c12" />
      <path d="M97 48h6v136h-6z" fill="#5d3a10" />
      <path d="M64 124h24v7h-24z M112 124h24v7h-24z" fill="#7d4c12" />
      <path d="M52 170h96v6q0 8-8 8h-80q-8 0-8-8z" fill="#b87522" />
    </>
  ),
  shoes: (
    <>
      <path d={OUTLINE.shoes} fill="#37506b" transform="translate(6 -14)" />
      <path d={OUTLINE.shoes} fill="#4c6b8c" />
      <path d="M130 108 Q178 114 182 140 L142 140 Q126 128 130 108Z" fill="#e9eeec" />
      <path d="M82 84 L106 74 M92 94 L116 84 M104 101 L126 93" stroke="#fffefb" strokeWidth="6" strokeLinecap="round" />
      <path d="M20 142 L183 142 L183 154 Q183 164 173 164 L30 164 Q19 164 19 153Z" fill="#fffefb" />
      <path d="M20 142h163v5h-163z" fill="#c4643f" />
    </>
  ),
  mug: (
    <>
      <path d={OUTLINE.mug} fill="#e9eeec" fillRule="evenodd" />
      <path d="M35 74 L143 74 L141 104 L37 104Z" fill="#c4643f" />
      <path d="M40 44 L138 44 Q144 44 144 50 L144 54 L34 54 L34 50 Q34 44 40 44Z" fill="#cbd6d2" />
    </>
  ),
  cap: (
    <>
      <path d={OUTLINE.cap} fill="#37506b" />
      <path d="M100 48 Q86 88 92 136 Q74 138 62 146 Q34 152 28 128 Q22 58 90 48Z" fill="#2c4159" />
      <path d="M160 112 Q196 122 194 142 Q192 152 178 148 Q120 132 62 146 Q70 118 160 112Z" fill="#c4643f" />
    </>
  ),
  tote: (
    <>
      <path d={OUTLINE.tote} fill="#cdb58d" fillRule="evenodd" />
      <path d="M36 134 L164 134 L168 176 Q168 184 160 184 L40 184 Q32 184 32 176Z" fill="#37506b" />
    </>
  ),
  giftcard: (
    <>
      <path d={OUTLINE.giftcard} fill="#1f6b57" />
      <path d="M58 52h18v104h-18z" fill="#fffefb" />
      <path d="M67 104 Q34 74 42 92 Q46 104 67 104 Q100 74 92 92 Q88 104 67 104Z" fill="#fffefb" stroke="#1f6b57" strokeWidth="4" />
    </>
  ),
  kettle: (
    <>
      <path d={OUTLINE.kettle} fill="#4c6b8c" fillRule="evenodd" />
      <path d="M130 70 Q182 62 178 112 Q174 146 143 145 L140 128 Q162 128 162 108 Q162 85 133 88Z" fill="#2b2320" />
      <path d="M74 62 Q76 44 94 44 L94 32 L106 32 L106 44 Q124 44 126 62Z" fill="#37506b" />
      <path d="M57 144 L142 144 L146 168 Q147 178 137 178 L63 178 Q53 178 54 168Z" fill="#37506b" />
    </>
  ),
  grinder: (
    <>
      <path d={OUTLINE.grinder} fill="#2b2320" />
      <path d="M58 52 L142 52 L128 92 L72 92Z" fill="#cbd6d2" />
      <path d="M66 70 L134 70 L128 92 L72 92Z" fill="#7d3f1f" />
      <path d="M66 92 L134 92 L138 172 Q138 182 128 182 L72 182 Q62 182 62 172Z" fill="#c4643f" />
      <path d="M76 120h48v44h-48z" fill="#a14e2e" />
      <path d="M94 138h12v8h-12z" fill="#fffefb" />
      <path d="M148 14h16v32h-16z" fill="#7d3f1f" />
    </>
  ),
  coffee: (
    <>
      <path d={OUTLINE.coffee} fill="#5d3a26" />
      <path d="M58 22h84v14h-84z" fill="#3b2a22" />
      <path d="M46 66 L58 46 L66 46 L62 182 L56 182 Q46 182 46 172Z" fill="#4a2d1d" />
      <path d="M66 84h72v66h-72z" fill="#efe3cf" />
      <path d="M102 96 Q124 96 122 117 Q120 138 102 138 Q82 138 82 117 Q82 96 102 96Z" fill="#7d3f1f" />
      <path d="M104 97 Q94 108 103 117 Q112 126 100 138" fill="none" stroke="#efe3cf" strokeWidth="5" />
    </>
  ),
  pot: (
    <>
      <path d={OUTLINE.pot} fill="#c4643f" />
      <path d="M92 92 L95 66 Q62 68 54 34 Q88 30 98 52 Q104 18 146 18 Q148 58 106 66 L106 92Z" fill="#1f6b57" />
      <path d="M53 122 L147 122 L145 132 L55 132Z" fill="#a14e2e" />
      <path d="M126 132 L145 132 L136 174 Q134 182 126 182 L112 182Z" fill="#a14e2e" />
    </>
  ),
  seeds: (
    <>
      <path d={OUTLINE.seeds} fill="#efe3cf" />
      <path d="M54 18 L146 18 Q152 18 152 24 L152 48 L48 48 L48 24 Q48 18 54 18Z" fill="#1f6b57" />
      <path d="M100 160 L100 116" stroke="#1f6b57" strokeWidth="7" />
      <path d="M100 146 Q74 148 70 126 Q94 124 100 146Z M100 154 Q126 154 130 134 Q106 132 100 154Z" fill="#1f6b57" />
      <g fill="#c4643f"><circle cx="100" cy="72" r="14" /><circle cx="121" cy="87" r="14" /><circle cx="113" cy="111" r="14" /><circle cx="87" cy="111" r="14" /><circle cx="79" cy="87" r="14" /></g>
      <circle cx="100" cy="94" r="13" fill="#5d3a10" />
    </>
  ),
  shears: (
    <>
      <path d="M132 24 Q142 14 148 28 Q148 66 116 114 L96 104Z" fill="#a9b9b4" />
      <path d="M88 16 Q98 8 104 20 L114 104 L90 112 Q76 60 88 16Z" fill="#cbd6d2" />
      <path d="M86 102 L110 104 L92 164 Q84 188 66 182 Q50 174 58 148 Q70 114 86 102Z" fill="#c4643f" />
      <path d="M124 104 Q132 112 148 150 Q156 178 138 184 Q122 186 116 164 L100 108Z" fill="#a14e2e" />
      <circle cx="106" cy="105" r="9" fill="#2b2320" />
    </>
  ),
  gloves: (
    <>
      <path d={OUTLINE.gloves} fill="#d08a2e" />
      <path d="M55 146 L145 146 L146 176 Q146 184 138 184 L62 184 Q54 184 54 176Z" fill="#37506b" />
      <path d="M55 146h90v8h-90z" fill="#2c4159" />
      <path d="M86 78 L87 96 M110 78 L109 96 M132 84 L128 100" stroke="#7d4c12" strokeWidth="5" strokeLinecap="round" />
    </>
  ),
  planter: (
    <>
      <path d="M28 104 Q22 72 46 66 Q48 40 74 46 Q86 22 108 38 Q134 26 142 52 Q168 48 168 74 Q182 82 174 104Z" fill="#1f6b57" />
      <path d="M52 98 Q50 78 66 70 M100 98 Q98 70 112 58 M146 98 Q148 82 138 74" fill="none" stroke="#58a08a" strokeWidth="6" strokeLinecap="round" />
      <path d="M28 160h18v20h-18z M154 160h18v20h-18z" fill="#5d3a26" />
      <path d="M20 98 L180 98 Q186 98 186 104 L186 158 Q186 164 180 164 L20 164 Q14 164 14 158 L14 104 Q14 98 20 98Z" fill="#b98d5c" />
      <path d="M14 128h172v6h-172z" fill="#8a6338" />
      <path d="M28 98h18v66h-18z M154 98h18v66h-18z" fill="#a87c4c" />
    </>
  ),
  pillow: (
    <>
      <path d={OUTLINE.pillow} fill="#4c6b8c" />
      <path d="M56 36 Q66 104 56 172 M100 40 V166 M144 36 Q134 104 144 172" fill="none" stroke="#e9eeec" strokeWidth="9" />
    </>
  ),
  rug: (
    <>
      <path d={OUTLINE.rug} fill="#efe3cf" />
      <path d="M34 22h132v142h-132z" fill="#a14e2e" />
      <path d="M46 34h108v118h-108z" fill="none" stroke="#efe3cf" strokeWidth="5" />
      <path d="M100 46 L140 93 L100 140 L60 93Z" fill="#37506b" />
      <path d="M100 68 L121 93 L100 118 L79 93Z" fill="#d08a2e" />
    </>
  ),
  mat: (
    <>
      <path d={OUTLINE.mat} fill="#8fa39d" />
      <path d="M44 40 L156 40 Q134 40 134 72 Q134 104 156 104 L44 104 Q22 104 22 72 Q22 40 44 40Z" fill="#a9b9b4" />
      <circle cx="156" cy="72" r="32" fill="#6d827c" />
      <path d="M156 52 Q176 54 175 73 Q172 90 155 89 Q142 86 143 72 Q147 61 157 64 Q164 68 160 76" fill="none" stroke="#cbd6d2" strokeWidth="5" />
      <path d="M40 124h98 M40 146h98" stroke="#6d827c" strokeWidth="5" strokeDasharray="6 10" />
    </>
  ),
  box: (
    <>
      <path d={OUTLINE.box} fill="#b98d5c" />
      <path d="M28 60 L100 84 L100 182 Q97 182 94 180 L34 157 Q28 155 28 148Z" fill="#a87c4c" />
      <path d="M100 32 L166 56 L172 60 L100 84 L28 60 L34 56Z" fill="#cda673" />
    </>
  ),
};

const WORDS: [RegExp, ArtKind][] = [
  [/boot/i, 'boots'],
  [/shoe|sneaker|trainer|sandal/i, 'shoes'],
  [/sock|stocking|tights/i, 'socks'],
  [/jacket|coat|parka|hoodie|sweater|fleece|vest/i, 'jacket'],
  [/shirt|\btee\b|\btop\b|polo/i, 'shirt'],
  [/\bmugs?\b|\bcups?\b/i, 'mug'],
  [/cap|hat|beanie/i, 'cap'],
  [/kettle|teapot|coffee ?pot/i, 'kettle'],
  [/grinder|\bmill\b/i, 'grinder'],
  [/\bbox\b/i, 'box'],
  [/seeds?\b/i, 'seeds'],
  [/shears|scissors|pruner|secateur/i, 'shears'],
  [/gloves?\b|mitten/i, 'gloves'],
  [/raised bed|planter/i, 'planter'],
  [/\bpots?\b/i, 'pot'],
  [/pillow|cushion/i, 'pillow'],
  [/\b(pad|mat)\b/i, 'mat'],
  [/\brugs?\b|carpet/i, 'rug'],
  [/coffee|beans?\b|espresso|roast/i, 'coffee'],
  [/tote|bag|pack/i, 'tote'],
];

/** Pick a drawing from the product's own name. Anything unknown is a plain box. */
export function artFor(p: Product): ArtKind {
  if (p.giftCard) return 'giftcard';
  return WORDS.find(([re]) => re.test(p.name))?.[1] ?? WORDS.find(([re]) => re.test(p.category))?.[1] ?? 'box';
}

export function Goods({ art }: { art: ArtKind }) {
  return (
    <svg className="goods" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      {BODY[art]}
    </svg>
  );
}

/** What is left on the board when a product has gone. */
export function Shadow({ art, lost = false }: { art: ArtKind; lost?: boolean }) {
  return (
    <svg className={`shadow ${lost ? 'is-lost' : ''}`} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <path d={OUTLINE[art]} fillRule="evenodd" />
    </svg>
  );
}

/** The mark: a ferret's bandit mask, looking out of a peg hole. */
export function Mark({ className = '' }: { className?: string }) {
  return (
    <svg className={`mark ${className}`} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <circle cx="32" cy="32" r="32" fill="#12332f" />
      <clipPath id="fm"><circle cx="32" cy="32" r="32" /></clipPath>
      <g clipPath="url(#fm)">
        <circle cx="15" cy="23" r="7.5" fill="#efe3cf" /><circle cx="49" cy="23" r="7.5" fill="#efe3cf" />
        <circle cx="15.5" cy="24" r="3.6" fill="#a9764f" /><circle cx="48.5" cy="24" r="3.6" fill="#a9764f" />
        <path d="M32 15 Q53 15 53 36 Q53 46 48 51 Q47 58 50 66 L14 66 Q17 58 16 51 Q11 46 11 36 Q11 15 32 15Z" fill="#efe3cf" />
        <path d="M12 33 Q14 25 23 26 Q29 27 32 31 Q35 27 41 26 Q50 25 52 33 Q52 42 43 42 Q36 42 32 36 Q28 42 21 42 Q12 42 12 33Z" fill="#6b4630" />
        <circle cx="22.5" cy="34" r="3.3" fill="#12332f" /><circle cx="41.5" cy="34" r="3.3" fill="#12332f" />
        <circle cx="23.6" cy="32.9" r="1.1" fill="#fff" /><circle cx="42.6" cy="32.9" r="1.1" fill="#fff" />
        <path d="M28.6 45 Q32 42.8 35.4 45 Q35 48.6 32 49.2 Q29 48.6 28.6 45Z" fill="#c4643f" />
      </g>
    </svg>
  );
}
