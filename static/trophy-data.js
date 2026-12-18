// These local keys also select the medal artwork. List order is display order only.
export const collections = {
  trail: '训练足迹',
  tempo: '训练节奏',
  explore: '动作探索',
  craft: '技巧进阶',
  secret: '秘密彩蛋',
}

function badge(type, key, name, en, text, goal, unit, hint, extra = {}) {
  return { type, key, name, en, text, goal, unit, hint, hidden: type === 'secret', ...extra }
}

export const challenges = [
  badge('trail', 'debut', '第一笔', 'First Mark', '勾选一组并保存训练', 1, '组',
    '从一个动作开始。结束训练并保存后，已完成的组就会记入足迹。'),
  badge('trail', 'fifty', '力量积累', 'Building Blocks', '累计完成 50 组', 50, '组',
    '负重与自重练习都计入，每个勾选的组算一组。'),
  badge('trail', 'journal', '十日手记', 'Field Notes', '在 10 个训练日写下笔记', 10, '天',
    '结束训练时记一句感受。同一天多篇笔记算一天，空白笔记不计。'),
  badge('trail', 'perfect', '满格收工', 'Full House', '累计 3 天，多动作训练完成率达 100%', 3, '天',
    '每次至少有两种动作，保存时全部组都已勾选。累计三个不同日期即可，无需连续。'),
  badge('trail', 'echo', '千次回响', 'A Thousand Echoes', '累计完成 1,000 次动作', 1000, '次',
    '把每个已完成组的实际次数相加，不区分重量。'),

  badge('tempo', 'star', '自律之星', 'In Rhythm', '同一周内训练 3 天', 3, '天',
    '从周一到周日算一周，展示历史上训练天数最多的一周。', { sprite: 'gold' }),
  badge('tempo', 'rhythm', '隔拍起舞', 'Skip a Beat', '练一天、休一天，完成 3 个训练日', 3, '天',
    '相邻训练日恰好隔一个休息日，例如周二、周四、周六。显示最长达成记录。'),
  badge('tempo', 'bus', '固定班车', 'The Regular', '连续 4 周在同一星期几训练', 4, '周',
    '例如连续四个周三都有训练。其他日期可以照常安排，展示历史最长纪录。'),
  badge('tempo', 'dawn', '朝暮相逢', 'Dawn to Dusk', '不同日的上午和傍晚练过同一动作', 2, '时段',
    '按本地开始时间，上午为 05:00 至 11:59，傍晚为 17:00 至 21:59。缺少时间的记录跳过。'),
  badge('tempo', 'flame', '月月有火', 'Keep the Flame', '有 6 个月各训练至少 4 天', 6, '个月',
    '按自然月累计，月份可以不连续。同一天多练只点亮一天。'),

  badge('explore', 'globe', '环游一圈', 'World Tour', '一次训练完成 6 种动作', 6, '种',
    '同一份记录中，每种动作至少完成一组。重复出现的动作只算一种。'),
  badge('explore', 'orbit', '三颗卫星', 'Triple Orbit', '有 3 种动作各练过至少 3 天', 3, '种',
    '每种动作单独累计日期，三个动作可以在不同的日子练。'),
  badge('explore', 'transfer', '跨线飞行', 'Connecting Flights', '在 3 个不同计划中练过同一动作', 3, '套',
    '以保存训练时的计划编号为准，改名不会增加进度，删除计划也不会影响历史。'),
  badge('explore', 'compass', '动作探索者', 'Trailblazer', '累计体验 15 种动作', 15, '种',
    '每个动作完成一组就算探索成功，不要求在同一次训练完成。', { sprite: 'blue' }),
  badge('explore', 'reunion', '新朋旧友', 'Reunion Tour', '同场练习一个新动作和一个久违的动作', 1, '场',
    '一份记录里既有第一次练的动作，也有距离上次练习至少 14 天的动作。'),

  badge('craft', 'steady', '稳如磐石', 'Rock Solid', '同一动作连续 3 组重量和次数都相同', 3, '组',
    '在同一动作的逐组记录里完成。未勾选的组会中断组合，零负重也可以。'),
  badge('craft', 'climb', '三级火箭', 'Three Stages', '同一动作连续 3 组次数逐组增加', 3, '组',
    '例如 6、8、10 次。只看本次逐组记录里的相邻完成组，无需增加重量。'),
  badge('craft', 'level', '再多一次', 'One More Rep', '同动作、同重量，超过以往单组最高次数', 1, '次',
    '首日建立基准。之后每个训练日按动作和重量各取最高次数，与此前日期的最佳成绩比较。零负重也计入。',
    { repeatable: true }),
  badge('craft', 'specialist', '老练搭档', 'Longtime Partners', '同一动作累计完成 200 组', 200, '组',
    '按动作分别累积，展示组数最多的那一个动作。'),
  badge('craft', 'crew', '全能工坊', 'All-Rounder', '每场至少练 3 种动作，累计完成 500 组', 500, '组',
    '一场至少完成三种动作，这一场的所有完成组就能计入。'),

  badge('secret', 'mirror', '镜中猫头鹰', 'Looking Glass', '同一动作连续 3 组次数首尾相同、中间不同', 1, '次',
    '猫头鹰左右张望，又回到原点。比如 8、10、8 次。'),
  badge('secret', 'wave', '鲸鱼来信', 'Whale Mail', '在训练笔记中留下 🐳 或 🐋', 1, '封',
    '把一只小鲸鱼藏进训练笔记，保存后就能收到回信。'),
  badge('secret', 'twins', '双份烟花', 'Double Spark', '在月份和日期相同的日子训练并写笔记', 1, '天',
    '例如 3 月 3 日或 11 月 11 日，给当天的训练留一句话。'),
  badge('secret', 'weekdays', '七星连珠', 'Seven Stars', '集齐周一到周日的训练印记', 7, '天',
    '周一到周日各有一颗星。可以跨周、跨月收集，无需连续训练。', { sprite: 'violet' }),
  badge('secret', 'duet', '默契双打', 'Perfect Duet', '同场两种动作的次数变化完全一致', 1, '对',
    '两个动作各完成至少两组，次数顺序相同且有变化。例如两个动作都做了 10、8、8 次。', { sprite: 'silver' }),
]

// Each track starts at the original unlock goal. Bounded and one-off feats stay one-off.
export const ranks = ['初阶', '稀有', '史诗', '传说', '神话']
export const upgrades = {
  fifty: [200, 500, 1000, 5000],
  echo: [3000, 10000, 30000, 100000],
  journal: [30, 60, 120, 365],
  perfect: [10, 30, 60, 120],
  flame: [12, 18, 24, 36],
  orbit: [6, 12, 24, 48],
  compass: [30, 50, 100, 200],
  level: [5, 15, 30, 100],
  specialist: [400, 600, 1000, 2000],
  crew: [1000, 2000, 5000, 10000],
}
