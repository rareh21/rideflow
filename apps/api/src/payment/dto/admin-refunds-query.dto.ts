import {
    IsEnum,
    IsInt,
    IsOptional,
    IsString,
    Max,
    Min,
} from "class-validator";
import { Type } from "class-transformer";
import { RefundStatus } from "@prisma/client";

export class AdminRefundsQueryDto {
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    page?: number = 1;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(50)
    limit?: number = 10;

    @IsOptional()
    @IsEnum(RefundStatus)
    status?: RefundStatus;

    @IsOptional()
    @IsString()
    search?: string;
}
