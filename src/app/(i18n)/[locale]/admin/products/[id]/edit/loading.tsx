import { ProductEditFormLoading } from "@/features/products/components/ProductEditFormLoading";
import { ProductSubpageLoadingHeader } from "@/features/products/components/ProductDetailsLoadingParts";

/**
 * The header is the loaded one: the id comes from the URL and the title from
 * the list row that recorded the product (see ProductSubpageLoadingHeader).
 */
export default function EditProductLoadingPage() {
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <ProductSubpageLoadingHeader area="admin" page="edit" />
      <div className="flex-1 flex flex-col min-h-0 px-6">
        <ProductEditFormLoading />
      </div>
    </div>
  );
}
