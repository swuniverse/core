import {
  IsString,
  IsEmail,
  MinLength,
  MaxLength,
  IsInt,
  Equals,
  IsIn,
  IsOptional,
} from 'class-validator';
import { LOCALES, type Locale } from '@swuniverse/shared';

export class RegisterRequestDto {
  @IsString()
  @MinLength(3)
  @MaxLength(32)
  username: string;

  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @IsInt()
  factionId: number;

  // STU registration: rules and privacy notice must be accepted.
  @Equals(true, {
    message: 'Die Spielregeln/der Datenschutzhinweis wurde(n) nicht akzeptiert',
  })
  acceptedTerms: boolean;

  /** Language of the registration page; becomes the account's language. */
  @IsOptional()
  @IsIn(LOCALES)
  language?: Locale;
}
