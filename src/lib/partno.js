/* A part's number as shown everywhere: "172719 Rev A" (rev is optional) */
export const partNo = p => (!p ? '' : p.rev ? `${p.part_number} Rev ${p.rev}` : p.part_number)
