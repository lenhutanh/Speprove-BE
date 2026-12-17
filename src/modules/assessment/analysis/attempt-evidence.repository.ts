import { singleton } from 'tsyringe'
import { BaseRepository } from '~/core/persistence/base.repository'
import { AttemptEvidence, AttemptEvidenceType } from './attempt-evidence.model'
import { IAttemptEvidenceRepository } from './attempt-evidence.repository.interface'

@singleton()
export class AttemptEvidenceRepository
  extends BaseRepository<AttemptEvidenceType>
  implements IAttemptEvidenceRepository
{
  constructor() {
    super(AttemptEvidence)
  }
}
