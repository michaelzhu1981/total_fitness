// All surface coordinates use the same 100-unit disc, from the ladder to the large preview.
const craters = [[26, 35, 15], [57, 19, 7], [68, 64, 19], [23, 73, 6], [86, 35, 5], [45, 53, 4]]
const rock = `
  <path fill="#19192f" opacity=".19" d="M0 5 41 0 30 24 54 41 25 53 0 44ZM10 73 55 60 51 31 100 26V90L40 100Z"/>
  ${craters.map(([x,y,r]) => `<g transform="translate(${x} ${y}) rotate(-30)">
    <ellipse rx="${r}" ry="${r*.83}" fill="#18172d" opacity=".55"/>
    <ellipse cy="2" rx="${r*.8}" ry="${r*.58}" fill="currentColor" opacity=".45"/>
    <path d="M-${r} 0a${r} ${r*.83} 0 0 0 ${2*r} 0" stroke="#fff" stroke-opacity=".42" stroke-width="2" fill="none"/>
  </g>`).join('')}`

const ocean = `
  <path fill="#fff" opacity=".6" d="M7 28q7-6 17-4t19-3q-8 9-36 7M60 16q15 4 32-1v4q-20 4-32-3"/>
  <path fill="#167aba" d="M-20 49Q5 24 37 43T93 41T120 33V120H-20Z"/>
  <path fill="#65ebff" d="M-20 45Q3 23 36 40T96 37Q81 59 38 48T-20 54Z"/>
  <path fill="#eaffff" d="M-8 41Q8 24 34 39T74 48Q57 55 31 42T-8 41"/>
  <path fill="#10c1da" d="M-20 56Q0 79 38 57T120 55V120H-20Z"/>
  <path fill="#1861ad" d="M-20 57Q4 86 42 61T120 60V120H-20Z"/>
  <path fill="#90ffff" d="M15 69Q29 65 46 55T79 47Q67 43 43 60T15 69M54 76Q84 56 110 72Q85 61 54 76"/>
  <path fill="#143e8a" d="M-10 81Q35 92 59 76T120 84V120H-10Z"/>`

const oasis = `
  <path fill="#036c94" opacity=".44" d="M1 34Q49 60 102 15V115H-8Z"/>
  <g stroke-linejoin="round" stroke="#c1ffe2" stroke-width="3" fill="#2dba76">
    <path d="M-4 20 18 7 43 14 39 22 52 29 45 38 34 38 31 49 20 47 16 38 2 37Z"/>
    <path d="M23 51 36 49 57 61 51 71 39 76 33 93 27 83 29 69 18 60Z"/>
    <path d="M63 39 78 27 115 33 98 72 82 76 77 58 65 59 56 48Z"/>
  </g>
  <path fill="#96df50" d="M2 25 20 12 37 17 25 24 33 32 18 40 15 31ZM25 55 38 53 50 63 32 69ZM62 46 80 32 99 41 82 51 78 43Z"/>
  <path fill="#fff" opacity=".83" d="M-3 32Q30 12 70 22Q30 18-3 37M41 83Q77 71 110 81Q74 67 41 83"/>
  <g fill="#b2f678"><circle cx="66" cy="66" r="4"/><circle cx="57" cy="74" r="2"/><circle cx="52" cy="12" r="3"/></g>`

const city = `
  <circle cx="32" cy="38" r="17" fill="#ffefb4"/>
  <path fill="#302653" opacity=".64" d="M0 65V33h10v10h7V29h9v27h9V38h14v11h12V31h15v20h9V24h12v41Z"/>
  <g fill="#131935" stroke="#182244" stroke-width="2">
    <path d="M0 72V53h9V41h11v21h7V50h11V27h5V15h1v12h6v31h8V39h12v22h7V46h9V35h13v69H0Z"/>
  </g>
  <path fill="none" stroke="#ffe492" stroke-width="5" stroke-dasharray="3 4" d="M14 44v22M32 53v13M44 30v31M64 42v28M82 49v14M93 38v23"/>
  <path fill="#395391" d="M0 67Q35 58 100 68V110H0Z"/>
  <path fill="none" stroke="#ffcd67" stroke-width="3" d="M6 77Q46 58 98 75M25 96Q47 67 60 65M79 99Q79 77 22 65"/>
  <path fill="none" stroke="#fffacc" stroke-width="3" stroke-dasharray="3 5" d="M4 83Q38 65 92 80M34 95Q63 69 88 84"/>`

const civilization = `
  <path fill="#101b43" opacity=".75" d="M0 40 20 50 48 36 69 56 100 33V110H0Z"/>
  <path fill="#d9ffff" d="m50 7 10 34-10 25-10-25zM30 23l9 24-5 12-8-19zM74 17l1 26-11 15-3-17z"/>
  <path fill="currentColor" d="M50 12v47l8-18zM31 32l3 22 3-7zM73 25l-8 29-2-12z"/>
  <path fill="none" stroke="#65f6ff" stroke-width="3" d="M1 50 22 60 23 81 37 83 40 100M100 52 76 64 76 76 57 88V100M36 61 50 69 66 60"/>
  <circle cx="50" cy="69" r="6" fill="#fff4a1"/>`

// Two halves let the orbit pass behind the globe and in front of it.
const orbit = `<g transform="rotate(-26 50 50)" fill="none">
  <path d="M-23 50a73 17 0 0 0 146 0" stroke="#ffdc78" stroke-width="6"/>
  <path d="M-23 50a73 17 0 0 0 146 0" stroke="white" stroke-width="2"/>
  <path d="M-28 50a78 22 0 0 0 156 0" stroke="#fff6b5" stroke-width="2"/>
  <circle cx="123" cy="50" r="7" fill="#fff7b4"/>
</g><path fill="#fff8ca" d="M2 0 5 10 15 13 5 16 2 26-1 16-11 13-1 10ZM105 60l2 8 8 2-8 2-2 8-2-8-8-2 8-2Z"/>`

const surfaces = [rock, ocean, oasis, city, civilization]
export function sphere(p, stage = p.stage) {
  return `<span class="sphere stage-${stage}" style="--planet:${p.color};--tilt:${p.tilt}deg" aria-hidden="true">
    ${stage === 4 ? '<svg class="far-ring" viewBox="0 0 100 100"><ellipse transform="rotate(-26 50 50)" cx="50" cy="50" rx="73" ry="17" fill="none" stroke="#e8ac4b" stroke-width="5"/></svg>' : ''}
    <span class="globe"><svg viewBox="0 0 100 100">${surfaces[stage]}</svg></span>
    ${stage === 4 ? `<svg class="near-ring" viewBox="0 0 100 100">${orbit}</svg>` : ''}
  </span>`
}
