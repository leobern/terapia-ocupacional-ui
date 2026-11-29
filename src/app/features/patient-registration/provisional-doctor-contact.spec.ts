import { ProvisionalDoctorContact } from './provisional-doctor-contact';

describe('ProvisionalDoctorContact', () => {
  it('guarda os contatos criados na memória e lista em ordem alfabética', async () => {
    const source = new ProvisionalDoctorContact();

    expect(await source.list()).toEqual([]);
    const paulo = await source.create({ name: 'Paulo Mendes', phone: '11999998888', specialty: 'Nefrologia' });
    const ana = await source.create({ name: 'Ana Souza', phone: '11988887777', specialty: 'Cardiologia' });

    expect([paulo.id, ana.id, paulo.onPlatform]).toEqual([1, 2, false]);
    expect((await source.list()).map(d => d.name)).toEqual(['Ana Souza', 'Paulo Mendes']);
  });

  it('trocar o médico só devolve o escolhido (sem API)', async () => {
    const source = new ProvisionalDoctorContact();
    const doctor = await source.create({ name: 'Ana Souza', phone: '11988887777', specialty: 'Cardiologia' });

    expect(await source.assign('p1', doctor)).toBe(doctor);
  });
});
