import {
  decodeDoctorChoice,
  type DoctorContact,
  DoctorFieldError,
  doctorInitials,
  encodeDoctorChoice,
  formatPhone,
  matchDoctor,
  validateDiagnosis,
  validatePhone,
  validateSpecialty,
  whatsappUrl,
  withoutDoctorTitle,
} from './responsible-doctor';

const doctor = (id: number, name: string): DoctorContact => ({
  id,
  name,
  onPlatform: false,
  phone: null,
  specialty: null,
});

describe('responsible-doctor', () => {
  const doctors = [doctor(1, 'Carlos Eduardo Lima'), doctor(2, 'Carla Souza'), doctor(3, 'Dra. Helena Prado')];

  describe('validateDiagnosis', () => {
    it('exige texto e limita a 20.000 caracteres', () => {
      expect(validateDiagnosis('   ')).toEqual({ code: 'diagnosisRequired' });
      expect(validateDiagnosis('a'.repeat(20_001))).toEqual({ code: 'diagnosisTooLong' });
      expect(validateDiagnosis('  Pneumonia  ')).toEqual({ value: 'Pneumonia' });
    });
  });

  describe('matchDoctor', () => {
    it('aceita o chip de um médico da lista e rejeita id que não existe como nome novo inválido', () => {
      expect(matchDoctor('id:2', doctors)).toEqual({ value: { id: 2, kind: 'existing' } });
      expect(matchDoctor('id:99', doctors)).toEqual({ code: 'doctorFullName' });
    });

    it('acha pelo nome exato, sem acento, caixa nem "Dr./Dra."', () => {
      expect(matchDoctor('helena prado', doctors)).toEqual({ value: { id: 3, kind: 'existing' } });
      expect(matchDoctor('Dr. CARLOS eduardo lima', doctors)).toEqual({ value: { id: 1, kind: 'existing' } });
    });

    it('acha por parte do nome quando só um combina; mais de um é ambíguo', () => {
      expect(matchDoctor('eduardo', doctors)).toEqual({ value: { id: 1, kind: 'existing' } });
      expect(matchDoctor('carl', doctors)).toEqual({ code: 'doctorAmbiguous' });
    });

    it('nome que não existe vira médico novo, mas precisa de nome e sobrenome', () => {
      expect(matchDoctor('Paulo Mendes', doctors)).toEqual({ value: { kind: 'new', name: 'Paulo Mendes' } });
      expect(matchDoctor('Paulo', doctors)).toEqual({ code: 'doctorFullName' });
      expect(matchDoctor('Dr. Paulo', doctors)).toEqual({ code: 'doctorFullName' });
      expect(matchDoctor('Paulo ' + 'x'.repeat(150), doctors)).toEqual({ code: 'doctorTooLong' });
    });

    it('sem nenhum cadastrado ainda aceita um nome novo', () => {
      expect(matchDoctor('Ana Lima', [])).toEqual({ value: { kind: 'new', name: 'Ana Lima' } });
    });
  });

  describe('encode/decode da resposta', () => {
    it('vai e volta, e valor desconhecido não é escolha', () => {
      expect(decodeDoctorChoice(encodeDoctorChoice({ id: 12, kind: 'existing' }))).toEqual({
        id: 12,
        kind: 'existing',
      });

      expect(decodeDoctorChoice(encodeDoctorChoice({ kind: 'new', name: 'Ana Lima' }))).toEqual({
        kind: 'new',
        name: 'Ana Lima',
      });

      expect(decodeDoctorChoice('id:abc')).toBeNull();
      expect(decodeDoctorChoice('x')).toBeNull();
      expect(decodeDoctorChoice(undefined)).toBeNull();
    });
  });

  describe('validateSpecialty', () => {
    it('exige texto e limita a 100 caracteres', () => {
      expect(validateSpecialty(' ')).toEqual({ code: 'specialtyRequired' });
      expect(validateSpecialty('a'.repeat(101))).toEqual({ code: 'specialtyTooLong' });
      expect(validateSpecialty(' Cardiologia ')).toEqual({ value: 'Cardiologia' });
    });
  });

  describe('validatePhone / formatPhone', () => {
    it('aceita 10 a 13 dígitos, com máscara, e devolve só dígitos', () => {
      expect(validatePhone('(11) 99999-8888')).toEqual({ value: '11999998888' });
      expect(validatePhone('+55 11 99999-8888')).toEqual({ value: '5511999998888' });
      expect(validatePhone('1199')).toEqual({ code: 'phoneInvalid' });
      expect(validatePhone('')).toEqual({ code: 'phoneInvalid' });
    });

    it('formata celular, fixo e com 55; outro tamanho volta como veio', () => {
      expect(formatPhone('11999998888')).toBe('(11) 99999-8888');
      expect(formatPhone('1133334444')).toBe('(11) 3333-4444');
      expect(formatPhone('5511999998888')).toBe('(11) 99999-8888');
      expect(formatPhone('123')).toBe('123');
    });
  });

  describe('casos de borda', () => {
    it('busca com menos de 3 letras não casa por parte do nome (só nome novo com sobrenome)', () => {
      expect(matchDoctor('ca', doctors)).toEqual({ code: 'doctorFullName' });
    });

    it('DoctorFieldError sem texto do servidor tem mensagem vazia', () => {
      expect(new DoctorFieldError('name', 'MSG-20').message).toBe('');
      expect(new DoctorFieldError('phone', 'MSG-22', 'x').message).toBe('x');
    });

    it('WhatsApp: já com 55 (12 ou 13 dígitos) mantém; sem, acrescenta', () => {
      expect(whatsappUrl('11999998888')).toBe('https://wa.me/5511999998888');
      expect(whatsappUrl('5511999998888')).toBe('https://wa.me/5511999998888');
    });

    it('withoutDoctorTitle tira Dr./Dra. e espaços sobrando', () => {
      expect(withoutDoctorTitle('Dr.  Carlos   Lima')).toBe('Carlos Lima');
      expect(withoutDoctorTitle('Helena')).toBe('Helena');
    });
  });

  describe('doctorInitials', () => {
    it('primeira e última inicial, sem Dr./Dra.', () => {
      expect(doctorInitials('Dr. Carlos Eduardo Lima')).toBe('CL');
      expect(doctorInitials('Dra. Helena Prado')).toBe('HP');
      expect(doctorInitials('Madonna')).toBe('M');
      expect(doctorInitials('  ')).toBe('');
    });
  });
});
