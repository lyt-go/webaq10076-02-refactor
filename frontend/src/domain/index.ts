import * as excav_unit from './excav_unit'
import * as stratum_log from './stratum_log'
import * as artifact_reg from './artifact_reg'
import * as feature_log from './feature_log'
import * as photo_record from './photo_record'
import * as drawing_log from './drawing_log'
import * as sample_log from './sample_log'
import * as daily_log from './daily_log'
import * as grid_survey from './grid_survey'
import * as conservation from './conservation'
import * as staff_shift from './staff_shift'
import * as tool_check from './tool_check'
import * as burial_log from './burial_log'
import * as export_log from './export_log'
import * as backfill_log from './backfill_log'
import * as season_summary from './season_summary'
import * as research_note from './research_note'
import * as public_plan from './public_plan'

const DOMAINS = {
  excav_unit,
  stratum_log,
  artifact_reg,
  feature_log,
  photo_record,
  drawing_log,
  sample_log,
  daily_log,
  grid_survey,
  conservation,
  staff_shift,
  tool_check,
  burial_log,
  export_log,
  backfill_log,
  season_summary,
  research_note,
  public_plan,
}

export function domainFor(key: string) {
  const domain = DOMAINS[key as keyof typeof DOMAINS]
  if (!domain) throw new Error(`没有登记名为 ${key} 的本地领域模块`)
  return domain
}
