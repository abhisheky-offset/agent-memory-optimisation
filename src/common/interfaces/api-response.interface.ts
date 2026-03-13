export interface ApiResponse<T = any> {
  success: boolean;
  message: string;
  data: T;
}

export interface PaginatedData<T = any> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export class ResponseUtil {
  static success<T>(data: T, message = 'Request successful'): ApiResponse<T> {
    return { success: true, message, data };
  }

  static paginated<T>(
    items: T[],
    total: number,
    page: number,
    limit: number,
    message = 'Request successful',
  ): ApiResponse<PaginatedData<T>> {
    return {
      success: true,
      message,
      data: { items, total, page, limit },
    };
  }

  static error(message: string, data: any = null): ApiResponse {
    return { success: false, message, data };
  }
}
