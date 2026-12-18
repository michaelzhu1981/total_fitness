// Planet features rotate with the globe. Keep the lower latitudes free for the coastline.
function crater(x, y, r) {
  return `<g transform="translate(${x} ${y}) rotate(-30) scale(${r})">
    <ellipse rx="1" ry=".83" fill="#242947" opacity=".58"/>
    <ellipse cy=".17" rx=".83" ry=".61" fill="currentColor" opacity=".6"/>
    <path d="M-1 0a1 .83 0 0 0 2 0Q0 1.25-1 0" fill="#f1faff" opacity=".82"/>
  </g>`
}

const surfaces = {
  // Rust plains, polar ice and a branching canyon.
  mars: `
    <path fill="#cd3b21" d="M-5 19Q8 16 27 25T66 19L97 7l13 61-24-2-12 9-28-8-9 10-26-1-19-34Z"/>
    <path fill="#ff8551" d="M-2 12Q19 30 44 23T96 4L75 24 50 28 41 36 22 39 5 33ZM-5 52l29-3 9 12 21 6 20 21-49-4Z"/>
    <path fill="#913321" d="m25 38 14 4 18-6-7 5 16 2 17-6-13 10-21 1 12 8-17-6-12 2 4-6Z"/>
    <path stroke="#ffb078" stroke-width="1.6" fill="none" d="m23 37 16 6 21-1 9 2 15-8"/>
    <path fill="#ffecd4" d="M17 2 59-6 75 4 62 7 48 6 40 10 23 8Z"/>
    ${crater(17, 32, 7)}${crater(30, 21, 3)}${crater(76, 24, 4)}${crater(63, 74, 6)}`,

  // Deep cobalt with a dark vortex and whorls of white cloud.
  neptune: `
    <path fill="#2155dc" d="M-10 14Q57 39 109 10V89Q49 113-8 76Z"/>
    <path fill="#133698" d="M-10 43Q69 79 113 36V78Q45 107-10 64Z"/>
    <path fill="#5dbdff" opacity=".7" d="M-5 25Q59 48 105 23Q62 55-5 34ZM1 50Q52 82 104 46Q50 90 1 50ZM20 85Q53 103 92 77Q69 110 20 85"/>
    <ellipse cx="39" cy="41" rx="18" ry="8" fill="#142c93"/>
    <path fill="#82daff" d="M12 39Q39 20 63 43Q37 28 12 39M21 44Q49 55 69 42Q45 61 21 44"/>
    <path fill="#ebffff" d="M8 24Q35 38 55 31Q31 32 8 19ZM29 46Q45 51 68 39Q56 52 29 46M59 19Q78 20 99 7Q86 21 59 19"/>
    <path fill="none" stroke="#79cbff" stroke-width="1.3" d="M-4 9Q49 35 92 11M0 54Q46 86 104 50M19 80Q60 100 94 72"/>`,

  // Alternating cream and ochre cloud belts, with the Great Red Spot.
  jupiter: `
    <path fill="#ffedca" d="M-5 10H105V95H-5Z"/>
    <path fill="#a55330" d="M-5 3Q58 17 105 1V15Q50 29-5 15ZM-5 25Q29 34 53 30T105 22V35Q38 49-5 35ZM-5 49Q23 59 48 51T105 48V61Q45 74-5 58ZM-5 73Q48 96 105 71V81Q53 103-5 83Z"/>
    <path fill="#e89750" d="M-5 16Q61 30 105 14V21Q41 34-5 19ZM0 28Q24 41 49 34T99 28Q27 55 0 28M-5 43Q38 51 105 40Q51 56-5 46M0 53Q33 68 58 51L101 52Q50 74 0 53M-15 57Q56 82 100 62L99 67Q48 87 0 69"/>
    <path fill="none" stroke="#ffe4b1" stroke-width="2" d="M0 12Q43 24 100 11M0 33Q23 41 42 36T80 34L100 30M0 76Q51 95 100 72"/>
    <g transform="rotate(-9 65 49)">
      <ellipse cx="65" cy="49" rx="21" ry="12" fill="#fff1cc"/>
      <ellipse cx="65" cy="49" rx="17" ry="10" fill="#d64820"/>
      <ellipse cx="64" cy="49" rx="11" ry="6" fill="#a32b16"/>
      <path d="M51 52Q61 57 76 50Q69 60 51 52" fill="#ff9962"/>
    </g>`,

  // Curled golden cloud fronts.
  venus: `
    <path fill="#efa029" d="M0 6Q29 30 60 12T110 4V100H-4Z"/>
    <path fill="#ffe375" d="M-5 8Q32 42 64 14T115 17Q87 9 62 28T-5 20ZM-4 33C38 73 57 2 108 34C47 22 46 87-4 52ZM3 67C46 100 57 22 106 49C71 50 57 105 3 79Z"/>
    <path fill="#fff7bf" d="M-3 4Q35 28 63 5T98 4Q84-3 69 6T-3 12ZM-3 30Q27 51 60 28C84 11 106 29 108 35Q79 16 54 40T-3 30M22 68Q36 79 66 52T108 49Q91 37 64 60T22 68"/>
    <path fill="none" stroke="#c56a24" stroke-width="2.5" opacity=".63" d="M0 29Q38 44 56 24M9 54C52 90 77 5 107 47M32 87Q44 94 80 65"/>`,

  // A pale lavender ice giant with a permanent tilted ring.
  uranus: `
    <path fill="#8057da" d="M-5 23Q49 55 105 19V83L43 114-6 79Z"/>
    <path fill="#cfa7ff" d="M-5 21Q46 49 105 16L104 28Q44 62-5 28ZM-5 51Q51 81 105 49Q54 92-5 59Z"/>
    <path fill="#f7defe" opacity=".7" d="M12 11Q43 31 88 12Q47 37 12 11M-5 22Q48 55 101 26Q48 59-5 26M3 48Q51 75 97 45Q54 82 3 48"/>
    <path fill="#6540ad" d="M0 68Q46 96 100 65Q48 111 0 68"/>`,

  // Lunar maria and overlapping impact craters.
  moon: `
    <path fill="#505c77" opacity=".46" d="M9 10Q15 25 39 17T65 31L49 51 22 60Q5 52 12 38ZM71 13Q62 31 81 47L72 57 59 50 56 34ZM31 79Q60 57 87 80L68 98 43 90Z"/>
    ${crater(25, 32, 15)}${crater(45, 17, 6)}${crater(69, 49, 17)}${crater(78, 23, 7)}
    ${crater(32, 55, 8)}${crater(17, 64, 4)}${crater(43, 82, 9)}${crater(48, 41, 3)}`,
}

// Each stage adds to the inhabited hemisphere without replacing the underlying planet.
const ocean = `
  <path fill="#0c659e" d="M-15 57Q16 80 41 71T76 69Q90 71 115 52V120H-15Z"/>
  <path fill="#25d9e9" d="M-15 57Q16 80 41 71T76 69Q90 71 115 52Q91 77 74 75T38 81Q13 84-15 57"/>
  <path fill="#edffff" d="M-15 57Q19 80 48 69T80 69Q60 63 38 74T1 65M31 84Q51 72 71 79Q54 76 31 84"/>
  <path fill="#33bfff" d="M19 90Q33 99 59 85T97 82Q80 63 53 84T19 90"/>`

const oasis = `
  <path stroke="#c0ffe1" stroke-width="2" fill="#17924a" d="M7 70 18 61 31 65 44 56 56 63 50 72 64 77 52 83 33 80 25 87Z"/>
  <path fill="#9fe14b" d="M8 69 19 61 30 65 43 57 52 62 42 67 34 73 17 72Z"/>
  <path fill="#54bd51" d="m65 68 14-7 11 4-5 7-9 3Z"/>
  <path fill="#cef87d" d="m66 68 13-7 8 4-10 2Z"/>`

const city = `
  <path fill="#111939" stroke="#ffda85" stroke-width="1.2" d="M35 77V57H46V44H56V68H61V52H71V64H82V76L60 83Z"/>
  <path stroke="#ffef8c" stroke-width="5" stroke-dasharray="3 3" d="M41 60v13M51 47v26M66 55v21M77 67v7"/>
  <path stroke="#ffcc67" stroke-width="2" fill="none" d="M51 45V36M27 89Q50 73 79 85M60 79 69 96"/>
  <circle cx="51" cy="36" r="2.5" fill="#fff6b3"/>`

const technology = `
  <path fill="none" stroke="#7afaff" stroke-width="2.5" d="M18 77 48 86 87 77M50 86V99"/>
  <path fill="#fff" d="M12 7 15 17 25 20 15 23 12 33 9 23-1 20 9 17Z"/>`

const satellite = `<svg class="satellite" viewBox="0 0 100 100">
  <path stroke="#97eaff" stroke-width="1.8" fill="none" stroke-dasharray="4 4" d="M36-5C94-14 120 28 99 76"/>
  <g transform="translate(92 12) rotate(35)">
    <path stroke="#fff" stroke-width="3" d="M-13 0H13"/>
    <rect x="-5" y="-8" width="10" height="16" rx="2" fill="#ffe680" stroke="#fff" stroke-width="2"/>
    <path fill="#417bff" stroke="#adfaff" stroke-width="2" d="M-20-6h10V6h-10ZM10-6h10V6H10Z"/>
  </g>
  <path fill="#fff2af" d="M-5 10 0 23 12 27 0 31-5 44-9 31-21 27-9 23ZM106 68l3 9 9 3-9 3-3 9-3-9-9-3 9-3Z"/>
</svg>`

function ring(front) {
  return `<svg class="planet-ring" viewBox="0 0 100 100">
    <g transform="rotate(-20 50 50)" fill="none">
      <path d="M-24 50a74 13 0 0 ${front ? 1 : 0} 148 0" stroke="${front ? '#e8ceff' : '#a78bd5'}" stroke-width="5"/>
      <path d="M-28 50a78 17 0 0 ${front ? 1 : 0} 156 0" stroke="#ffefff" stroke-width="1.3"/>
    </g>
  </svg>`
}

// Offset settlements so the Martian canyon, Great Red Spot and lunar craters stay visible.
const coasts = {
  mars: 'rotate(-12 50 50)',
  neptune: 'rotate(9 50 50) translate(100 0) scale(-1 1)',
  jupiter: 'rotate(13 50 50) translate(98 17) scale(-1 .82)',
  venus: 'rotate(17 50 50)',
  uranus: 'rotate(-8 50 50) translate(0 12) scale(1 .88)',
  moon: 'rotate(21 50 50) translate(100 16) scale(-1 .84)',
}
const layers = [ocean, oasis, city, technology]
export function sphere(p, stage = p.stage) {
  const ringed = p.key === 'uranus'
  return `<span class="sphere stage-${stage}" style="--planet:${p.color}" aria-hidden="true">
    ${ringed ? ring(false) : ''}
    <span class="globe"><svg viewBox="0 0 100 100">
      <g class="surface-${p.key}" transform="rotate(${p.tilt} 50 50)">${surfaces[p.key]}</g>
      <g transform="${coasts[p.key]}">${layers.slice(0, stage).join('')}</g>
    </svg></span>
    ${ringed ? ring(true) : ''}
    ${stage === 4 ? satellite : ''}
  </span>`
}
