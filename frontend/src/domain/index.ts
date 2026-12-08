import * as tree from './tree'
import * as growth from './growth'
import * as pest from './pest'
import * as control from './control'
import * as soil from './soil'
import * as maintain from './maintain'
import * as route from './route'
import * as patrol from './patrol'
import * as damage from './damage'
import * as restore from './restore'
import * as signboard from './signboard'
import * as photo from './photo'
import * as fence from './fence'
import * as hazard from './hazard'
import * as seedling from './seedling'
import * as draft from './draft'
import * as expert from './expert'
import * as donation from './donation'
import * as env_data from './env_data'
import * as exportDomain from './export'
import * as fieldRecord from './field-record'

const DOMAINS = {
  tree,
  growth,
  pest,
  control,
  soil,
  maintain,
  route,
  patrol,
  damage,
  restore,
  signboard,
  photo,
  fence,
  hazard,
  seedling,
  draft,
  expert,
  donation,
  env_data,
  export: exportDomain,
  'field-record': fieldRecord,
}

export function domainFor(key: string) {
  const domain = DOMAINS[key as keyof typeof DOMAINS]
  if (!domain) throw new Error(`没有登记名为 ${key} 的本地领域模块`)
  return domain
}
