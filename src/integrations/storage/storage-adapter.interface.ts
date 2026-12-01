export interface StorageUploadResult {
  url: string;
  publicId?: string;
  format?: string;
  bytes?: number;
  provider: string;
  raw?: any;
}

export interface StorageAdapter {
  readonly name: string;
  upload(params: {
    file: string; // URL or base64 data URI
    folder?: string;
    resourceType?: string;
    publicId?: string;
  }): Promise<StorageUploadResult>;

  delete(publicId: string): Promise<void>;
}