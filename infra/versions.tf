terraform {
  required_version = ">= 1.9"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.80"
    }
  }

  # Remote state. Create the bucket and lock table once, by hand or in a
  # separate bootstrap stack, before the first `terraform init`.
  backend "s3" {
    # bucket         = "pr-reviewer-tfstate-<account-id>"
    # key            = "pr-reviewer/terraform.tfstate"
    # region         = "us-east-1"
    # dynamodb_table = "pr-reviewer-tflock"
    # encrypt        = true
  }
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = var.project
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}
