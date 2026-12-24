// sun-position.test.mjs — 日出日落估算的性质测试
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

async function load(name, keys) {
  const s = readFileSync(new URL('./' + name + '.js', import.meta.url), 'utf8')
  return import('data:text/javascript;base64,' + Buffer.from(s + '\nexport { ' + keys + ' };').toString('base64'))
}

const toMin = hm => {
  const m = /^(\d{2}):(\d{2})$/.exec(hm || '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN
}
const diff = (a, b) => Math.abs(toMin(a) - toMin(b))

for (const name of ['weather-sunrain', 'WeatherWdg-almanac']) {
  const { sunTimes, PROVINCE_SUN } = await load(name, 'sunTimes, PROVINCE_SUN')

  test(name + ' 已知城市与公开日出日落相差不超过 15 分钟', () => {
    const cases = [
      ['101220101', '2026-06-21', '05:03', '19:15'], // 合肥夏至
      ['101220101', '2026-12-21', '07:05', '17:13'], // 合肥冬至
      ['101130101', '2026-06-21', '06:30', '21:55'], // 乌鲁木齐夏至
      ['101010100', '2026-12-21', '07:33', '16:53'], // 北京冬至
      ['101280101', '2026-06-21', '05:41', '19:15'], // 广州夏至
    ]
    for (const [code, date, rise, set] of cases) {
      const s = sunTimes(code, date)
      assert.ok(diff(s.rise, rise) <= 15, `${code} ${date} 日出 ${s.rise} 应接近 ${rise}`)
      assert.ok(diff(s.set, set) <= 15, `${code} ${date} 日落 ${s.set} 应接近 ${set}`)
    }
  })

  test(name + ' 全部省份全年出日落合法且日出早于日落', () => {
    for (const prov of Object.keys(PROVINCE_SUN)) {
      for (let i = 0; i < 366; i++) {
        const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)
        const s = sunTimes('101' + prov + '0101', d)
        assert.match(s.rise, /^\d{2}:\d{2}$/)
        assert.match(s.set, /^\d{2}:\d{2}$/)
        assert.ok(toMin(s.rise) < toMin(s.set), `${prov} ${d}`)
        assert.ok(toMin(s.rise) >= 0 && toMin(s.set) <= 1439)
      }
    }
  })

  test(name + ' 非法输入回落到 06:00/18:30', () => {
    for (const [c, d] of [[null, '2026-06-21'], ['', '2026-06-21'], ['101220101', ''], ['101220101', 'bad'], ['101990101', '2026-06-21'], [12345, '2026-06-21'], ['101220101', null]]) {
      assert.deepEqual(sunTimes(c, d), { rise: '06:00', set: '18:30' })
    }
  })

  test(name + ' 北半球夏至昼长大于冬至，且南北有序', () => {
    const summer = '2026-06-21'
    const winter = '2026-12-21'
    const dayLen = (code, d) => {
      const s = sunTimes(code, d)
      return toMin(s.set) - toMin(s.rise)
    }
    for (const prov of Object.keys(PROVINCE_SUN)) {
      const code = '101' + prov + '0101'
      assert.ok(dayLen(code, summer) > dayLen(code, winter), prov)
    }
    // 纬度越高夏至昼越长
    assert.ok(dayLen('101050101', summer) > dayLen('101310101', summer)) // 黑龙江 > 海南
  })
}
