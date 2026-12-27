import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterRequestDto } from './register.dto';

const registration = {
  username: 'Tarkin',
  email: 'tarkin@galaxy.net',
  password: 'correct-horse',
  factionId: 1,
};

const errorsFor = async (body: object) =>
  (await validate(plainToInstance(RegisterRequestDto, body))).map((error) => error.property);

describe('RegisterRequestDto (sh-AUD-14)', () => {
  it('accepts a registration that confirms rules and privacy notice', async () => {
    expect(await errorsFor({ ...registration, acceptedTerms: true })).toEqual([]);
  });

  it('accepts only supported languages', async () => {
    const body = { ...registration, acceptedTerms: true };
    expect(await errorsFor({ ...body, language: 'en' })).toEqual([]);
    expect(await errorsFor({ ...body, language: 'fr' })).toEqual(['language']);
  });

  it.each([undefined, false, 'true'])('rejects acceptedTerms = %p like STU', async (acceptedTerms) => {
    expect(await errorsFor({ ...registration, acceptedTerms })).toEqual(['acceptedTerms']);
  });
});
