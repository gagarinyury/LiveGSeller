const { createStartOrContinueListingAdapter } = require("./adapters/start-or-continue-listing");
const { createSubmitListingFactsAdapter } = require("./adapters/submit-listing-facts");
const { createRequestPublishReviewAdapter } = require("./adapters/request-publish-review");
const { createApplyListingEditAdapter } = require("./adapters/apply-listing-edit");
const { createConfirmPublishListingAdapter } = require("./adapters/confirm-publish-listing");
const { createCreateListingDraftAdapter } = require("./adapters/create-listing-draft");
const { createGetListingDraftAdapter } = require("./adapters/get-listing-draft");
const { createListListingDraftsAdapter } = require("./adapters/list-listing-drafts");
const { createUpdateListingDraftAdapter } = require("./adapters/update-listing-draft");
const { createValidateListingDraftAdapter } = require("./adapters/validate-listing-draft");
const { createSuggestEbayCategoryAdapter } = require("./adapters/suggest-ebay-category");
const { createGetRequiredItemSpecificsAdapter } = require("./adapters/get-required-item-specifics");
const { createEstimateMarketPriceAdapter } = require("./adapters/estimate-market-price");
const { createListMediaAssetsAdapter } = require("./adapters/list-media-assets");
const { createAttachMediaToDraftAdapter } = require("./adapters/attach-media-to-draft");
const { createRemoveMediaFromDraftAdapter } = require("./adapters/remove-media-from-draft");
const { createPublishListingAdapter } = require("./adapters/publish-listing");
const { createGetUserListingsAdapter } = require("./adapters/get-user-listings");
const { createGetListingDetailsAdapter } = require("./adapters/get-listing-details");
const { createReviseListingAdapter } = require("./adapters/revise-listing");
const { createEndListingAdapter } = require("./adapters/end-listing");
const { createDeleteUnpublishedOfferAdapter } = require("./adapters/delete-unpublished-offer");

function buildRegistry(adapters) {
  const byName = new Map(adapters.map((adapter) => [adapter.name, adapter]));

  return {
    get(toolName) {
      return byName.get(toolName) || null;
    },
    list() {
      return adapters.slice();
    },
    listDeclarations() {
      return adapters.map((adapter) => adapter.declaration);
    },
    listDestructiveToolNames() {
      return adapters
        .filter((adapter) => adapter.destructive)
        .map((adapter) => adapter.name);
    },
  };
}

function createInternalActionRegistry(services) {
  const adapters = [
    createCreateListingDraftAdapter(services),
    createGetListingDraftAdapter(services),
    createListListingDraftsAdapter(services),
    createUpdateListingDraftAdapter(services),
    createValidateListingDraftAdapter(services),
    createSuggestEbayCategoryAdapter(services),
    createGetRequiredItemSpecificsAdapter(services),
    createEstimateMarketPriceAdapter(services),
    createListMediaAssetsAdapter(services),
    createAttachMediaToDraftAdapter(services),
    createRemoveMediaFromDraftAdapter(services),
    createPublishListingAdapter(services),
    createGetUserListingsAdapter(services),
    createGetListingDetailsAdapter(services),
    createReviseListingAdapter(services),
    createEndListingAdapter(services),
    createDeleteUnpublishedOfferAdapter(services),
  ];
  return buildRegistry(adapters);
}

function createPublicLiveRegistry(services) {
  return buildRegistry([
    createStartOrContinueListingAdapter(services),
    createSubmitListingFactsAdapter(services),
    createRequestPublishReviewAdapter(services),
    createApplyListingEditAdapter(services),
    createConfirmPublishListingAdapter(services),
  ]);
}

module.exports = {
  createInternalActionRegistry,
  createPublicLiveRegistry,
};
