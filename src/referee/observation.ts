// SPDX-License-Identifier: EPL-2.0
import type { IncidentEvent } from '../shared/footballApi';
const labels:Partial<Record<IncidentEvent['type'],string>>={foul:'Kontak pemain',offside:'Dugaan offside',handball:'Kontak bola dan lengan',dive:'Pemain terjatuh',injury:'Pemain cedera',confrontation:'Keributan pemain'};
/** Only an observed engine event, never a decision or fabricated foul. */
export function observationLabel(type:IncidentEvent['type']):string|null{return labels[type]??null;}
