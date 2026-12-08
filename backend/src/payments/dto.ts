import { Equals, IsBoolean, IsDate, IsEnum, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { PaymentCategory, PaymentProvider } from '@prisma/client';
import { IsBirr, Note, ToDate } from '../common/admin-dto';
import { PaginationDto } from '../common/pagination.dto';
import { IsPhoneNumber, NormalizePhone, TrimString } from '../common/validators';

export class SubmitPaymentDto {
  @IsIn(['REGISTRATION_FEE', 'AUCTION_PAYMENT']) category: 'REGISTRATION_FEE' | 'AUCTION_PAYMENT';
  /** Registration fee: the registration being paid for. */
  @IsOptional() @IsUUID() registrationId?: string;
  /** Auction payment: the auction the customer won. */
  @IsOptional() @IsUUID() auctionId?: string;
  @TrimString() @IsString() @Length(6, 40, { message: 'Enter the Telebirr transaction number from your SMS receipt.' }) reference: string;
  @NormalizePhone() @IsPhoneNumber() senderPhone: string;
  @IsBirr(1) amount: number;
  @ToDate() @IsDate({ message: 'Enter the date of the transfer.' }) transactionDate: Date;
  @IsOptional() @Note(0, 500) note?: string;
}

export class UpdatePaymentDto {
  @IsOptional() @TrimString() @IsString() @Length(6, 40) reference?: string;
  @IsOptional() @NormalizePhone() @IsPhoneNumber() senderPhone?: string;
  @IsOptional() @IsBirr(1) amount?: number;
  @IsOptional() @ToDate() @IsDate() transactionDate?: Date;
  /** The customer's answer to the information request. */
  @Note(3, 1000) response: string;
}

export class PaymentListQuery extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(40) status?: string;
  @IsOptional() @IsEnum(PaymentCategory) category?: PaymentCategory;
  @IsOptional() @IsIn(['me', 'unassigned', 'any']) assigned?: 'me' | 'unassigned' | 'any';
  @IsOptional() @TrimString() @IsString() @MaxLength(80) q?: string;
  @IsOptional() @IsIn(['true', 'false']) flagged?: 'true' | 'false';
  @IsOptional() @IsEnum(PaymentProvider) provider?: PaymentProvider;
}

/** The verifier attests each check was made against the real Telebirr statement. */
export class ApprovePaymentDto {
  @IsBoolean() @Equals(true, { message: 'Confirm the reference exists in the Telebirr statement.' }) referenceConfirmed: boolean;
  @IsBoolean() @Equals(true, { message: 'Confirm the amount received matches.' }) amountConfirmed: boolean;
  @IsBoolean() @Equals(true, { message: 'Confirm the sender phone number matches.' }) senderConfirmed: boolean;
  @Note(3, 2000) note: string;
}

export class DecisionNoteDto {
  @Note(5, 2000) note: string;
}

export class AssignDto {
  @IsUUID() userId: string;
}

export class RefundRequestDto {
  @IsUUID() paymentId: string;
  @TrimString() @IsString() @Length(6, 40) originalReference: string;
  /** The Telebirr number the original payment was made from. Not needed for Chapa payments. */
  @IsOptional() @NormalizePhone() @IsPhoneNumber() customerPhone?: string;
  /** Where the refund should be sent. Not needed for Chapa payments (the money goes back the way it came). */
  @IsOptional() @NormalizePhone() @IsPhoneNumber() destinationPhone?: string;
  @Note(10, 1000) reason: string;
  @IsOptional() @IsBirr(1) amount?: number;
}

export class RefundListQuery extends PaginationDto {
  @IsOptional() @IsString() @MaxLength(40) status?: string;
  @IsOptional() @IsIn(['me', 'any']) mine?: 'me' | 'any';
  @IsOptional() @TrimString() @IsString() @MaxLength(80) q?: string;
}

export class RefundReviewDto {
  @IsIn(['APPROVE', 'REJECT']) recommendation: 'APPROVE' | 'REJECT';
  @IsOptional() @IsBirr(1) recommendedAmount?: number;
  @Note(5, 2000) note: string;
}

export class RefundApproveDto {
  @IsBirr(1) approvedAmount: number;
  @Note(3, 2000) note: string;
}

export class RecordTransferDto {
  @TrimString() @IsString() @Length(6, 40) transferReference: string;
  @NormalizePhone() @IsPhoneNumber() destinationPhone: string;
  @ToDate() @IsDate() transferredAt: Date;
  @IsOptional() @Note(0, 1000) note?: string;
}

export class CompleteRefundDto {
  @IsBoolean() @Equals(true, { message: 'Confirm you saw the transfer in Mella’s Telebirr statement.' }) transferConfirmed: boolean;
  @Note(3, 1000) note: string;
}

export class StartRefundProcessingDto {
  /** CHAPA sends a Chapa payment back through Chapa (the default for those); MANUAL means a Telebirr transfer by hand. */
  @IsOptional() @IsIn(['CHAPA', 'MANUAL']) method?: 'CHAPA' | 'MANUAL';
}
